package taskflow.controller;

import taskflow.dto.GitHubDtos.BranchDto;
import taskflow.dto.GitHubDtos.CommentDto;
import taskflow.dto.GitHubDtos.CreateCommentRequest;
import taskflow.dto.GitHubDtos.CreateIssueRequest;
import taskflow.dto.GitHubDtos.CreatePullRequest;
import taskflow.dto.GitHubDtos.CreateReviewRequest;
import taskflow.dto.GitHubDtos.DispatchWorkflowRequest;
import taskflow.dto.GitHubDtos.IssueDto;
import taskflow.dto.GitHubDtos.MergePullRequest;
import taskflow.dto.GitHubDtos.PullDto;
import taskflow.dto.GitHubDtos.RepoDto;
import taskflow.dto.GitHubDtos.RepoLabelDto;
import taskflow.dto.GitHubDtos.ReviewDto;
import taskflow.dto.GitHubDtos.UpdateIssueRequest;
import taskflow.dto.GitHubDtos.UpdatePullRequest;
import taskflow.dto.GitHubDtos.WorkflowDto;
import taskflow.dto.GitHubDtos.WorkflowRunDto;
import taskflow.dto.ProjectDtos.AttachRepoRequest;
import taskflow.dto.ProjectDtos.CreateProjectRequest;
import taskflow.dto.ProjectDtos.JoinRequest;
import taskflow.dto.ProjectDtos.JoinRequestDto;
import taskflow.dto.ProjectDtos.JoinResponse;
import taskflow.dto.ProjectDtos.MemberDto;
import taskflow.dto.ProjectDtos.ProjectDto;
import taskflow.model.JoinStatus;
import taskflow.model.LinkedGithubAccount;
import taskflow.model.Project;
import taskflow.model.ProjectMember;
import taskflow.model.Role;
import taskflow.model.User;
import taskflow.repository.JoinRequestRepository;
import taskflow.repository.LinkedGithubAccountRepository;
import taskflow.repository.MessageRepository;
import taskflow.repository.ProjectMemberRepository;
import taskflow.repository.ProjectRepository;
import taskflow.repository.UserRepository;
import taskflow.service.AccessService;
import taskflow.service.GitHubService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.security.SecureRandom;
import java.util.*;

@RestController
@RequestMapping("/api/projects")
public class ProjectController {

    private static final String CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    private static final int CODE_LENGTH = 6;

    /** Roles that belong to the admin side and may approve join requests. */
    private static final Set<Role> APPROVER_ROLES = Set.of(Role.TEAM_LEAD, Role.ADMIN, Role.MANAGER);

    private final ProjectRepository projects;
    private final ProjectMemberRepository members;
    private final JoinRequestRepository joinRequests;
    private final LinkedGithubAccountRepository linkedAccounts;
    private final MessageRepository messages;
    private final UserRepository users;
    private final AccessService access;
    private final GitHubService gitHub;

    private final SecureRandom random = new SecureRandom();

    public ProjectController(ProjectRepository projects, ProjectMemberRepository members,
                             JoinRequestRepository joinRequests, LinkedGithubAccountRepository linkedAccounts,
                             MessageRepository messages, UserRepository users, AccessService access,
                             GitHubService gitHub) {
        this.projects = projects;
        this.members = members;
        this.joinRequests = joinRequests;
        this.linkedAccounts = linkedAccounts;
        this.messages = messages;
        this.users = users;
        this.access = access;
        this.gitHub = gitHub;
    }

    /** Admin/lead/manager: list their GitHub repositories to pick a project from. */
    @GetMapping("/github/repos")
    public List<RepoDto> myGithubRepos(@RequestParam(required = false) Long accountId, Authentication auth) {
        User user = access.requireUser(auth);
        access.requireAdmin(user);
        String token = resolveToken(user, accountId);
        return gitHub.listMyRepos(token);
    }

    /** Active GitHub token: the one from ?accountId= when given, else the user's active token. */
    private String resolveToken(User user, Long accountId) {
        if (accountId == null) {
            if (user.getGithubToken() == null) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Connect your GitHub account first");
            }
            return user.getGithubToken();
        }
        LinkedGithubAccount account = linkedAccounts.findById(accountId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Linked account not found"));
        if (!account.getUser().getId().equals(user.getId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "This account belongs to another user");
        }
        if (!LinkedGithubAccount.GITHUB.equals(account.getProvider())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Only GitHub accounts can be used for repositories");
        }
        return account.getToken();
    }

    /**
     * Creates a project. GitHub is completely optional: with a repo the project
     * is validated against GitHub and stores that account's token; without one
     * the project starts repo-less and the team lead attaches a repository
     * later from the project page. The invite code exists from creation either
     * way (the team lead needs it to request joining).
     */
    @PostMapping
    public ProjectDto create(@Valid @RequestBody CreateProjectRequest request, Authentication auth) {
        User user = access.requireUser(auth);
        access.requireAdmin(user);

        Project project = new Project();
        if (request.hasRepo()) {
            // The project is tied to the account whose repo was picked — not
            // necessarily the user's active account.
            String token = resolveToken(user, request.accountId());
            RepoDto repo = gitHub.getRepo(request.repoOwner().trim(), request.repoName().trim(), token);
            project.setName(repo.name());
            project.setRepoOwner(repo.owner());
            project.setRepoName(repo.name());
            project.setGithubToken(token);
        } else {
            if (request.name() == null || request.name().isBlank()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                        "Give the project a name (or pick a GitHub repository — its name is used)");
            }
            project.setName(request.name().trim());
        }
        project.setInviteCode(generateUniqueCode());
        project.setCreatedBy(user);
        projects.save(project);

        // creator is implicitly a member
        joinProject(project, user);
        return ProjectDto.from(project, 1);
    }

    /**
     * The team lead (or another approver) attaches the GitHub repository after
     * connecting their account on the project page. Stores owner/name and the
     * chosen account's token, and the project continues as usual.
     */
    @PostMapping("/{id}/repo")
    public ProjectDto attachRepo(@PathVariable long id, @Valid @RequestBody AttachRepoRequest request,
                                 Authentication auth) {
        User user = access.requireUser(auth);
        // fresh copy: this request modifies and saves the project
        Project project = access.requireFreshAccess(id, user);
        if (!canManage(user, project)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                    "Only this project's creator or leads can connect the repository");
        }
        String token = resolveToken(user, request.accountId());
        RepoDto repo = gitHub.getRepo(request.repoOwner().trim(), request.repoName().trim(), token);
        project.setRepoOwner(repo.owner());
        project.setRepoName(repo.name());
        project.setGithubToken(token);
        projects.save(project);
        access.evictProject(id);
        return ProjectDto.from(project, (int) members.countByProject(project));
    }

    /** Projects the current user CREATED (admin profile "Projects" panel). */
    @GetMapping("/created")
    public List<ProjectDto> created(Authentication auth) {
        User user = access.requireUser(auth);
        access.requireAdmin(user);
        return toDtos(projects.findByCreatedByOrderByCreatedAtDesc(user));
    }

    /**
     * Deletes a project (its creator only, from the profile "Projects" panel).
     * Removes the project, its members and its join requests. This does NOT
     * touch the GitHub repository itself — only the TaskFlow project.
     */
    @Transactional
    @DeleteMapping("/{id}")
    public void deleteProject(@PathVariable long id, Authentication auth) {
        User user = access.requireUser(auth);
        access.requireAdmin(user);
        Project project = projects.findWithCreatorById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Project not found"));
        if (!project.getCreatedBy().getId().equals(user.getId())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only the project creator can delete it");
        }
        // one bulk statement per child table, in FK-safe order
        messages.deleteAllByProjectId(id);
        joinRequests.deleteAllByProjectId(id);
        members.deleteAllByProjectId(id);
        projects.delete(project);
        access.evictProject(id);
    }

    /** Projects the current user created (admins) or joined via code (everyone). */
    @GetMapping("/my")
    public List<ProjectDto> mine(Authentication auth) {
        User user = access.requireUser(auth);
        Map<Long, Project> result = new LinkedHashMap<>();

        if (user.getUserType() == taskflow.model.UserType.ADMIN) {
            projects.findByCreatedByOrderByCreatedAtDesc(user)
                    .forEach(p -> result.put(p.getId(), p));
        }
        members.findByUserOrderByJoinedAtDesc(user)
                .forEach(m -> result.putIfAbsent(m.getProject().getId(), m.getProject()));

        return toDtos(result.values());
    }

    /** Project DTOs with member counts fetched for ALL projects in a single grouped query. */
    private List<ProjectDto> toDtos(Collection<Project> list) {
        if (list.isEmpty()) {
            return List.of();
        }
        List<Long> ids = new ArrayList<>(list.size());
        for (Project p : list) {
            ids.add(p.getId());
        }
        Map<Long, Long> counts = new HashMap<>();
        for (Object[] row : members.countByProjectIds(ids)) {
            counts.put((Long) row[0], (Long) row[1]);
        }
        List<ProjectDto> dtos = new ArrayList<>(list.size());
        for (Project p : list) {
            dtos.add(ProjectDto.from(p, counts.getOrDefault(p.getId(), 0L).intValue()));
        }
        return dtos;
    }

    /**
     * Normal user: enter the code given by a manager/lead. This no longer adds the
     * user directly: a PENDING join request is created and the project admin has to
     * approve it on their home page before the user can enter the project.
     */
    @PostMapping("/join")
    public JoinResponse join(@Valid @RequestBody JoinRequest request, Authentication auth) {
        User user = access.requireUser(auth);
        Project project = projects.findByInviteCodeIgnoreCase(request.code().trim())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Invalid code — no project found"));

        // Normal users must have connected their own GitHub account before they
        // can ask to enter a project — issues/PRs they create should be made
        // under their account. Team leads connect GitHub later on the project page.
        if (user.getUserType() == taskflow.model.UserType.NORMAL && !hasGithubToken(user)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Connect your GitHub account first (Profile → Accounts) before entering a project");
        }

        if (members.existsByProject_IdAndUser_Id(project.getId(), user.getId())) {
            return JoinResponse.joined(ProjectDto.from(project, (int) members.countByProject(project)));
        }
        if (joinRequests.findByProjectAndUserAndStatus(project, user, JoinStatus.PENDING).isEmpty()) {
            taskflow.model.JoinRequest jr = new taskflow.model.JoinRequest();
            jr.setProject(project);
            jr.setUser(user);
            joinRequests.save(jr);
        }
        return JoinResponse.pending();
    }

    /** Pending join requests for the projects this admin created (or helps manage). */
    @GetMapping("/join-requests")
    public List<JoinRequestDto> pendingJoinRequests(Authentication auth) {
        User admin = access.requireUser(auth);
        access.requireAdmin(admin);

        Set<Project> mine = new LinkedHashSet<>();
        projects.findByCreatedByOrderByCreatedAtDesc(admin).forEach(mine::add);
        members.findByUserOrderByJoinedAtDesc(admin).stream()
                .filter(m -> APPROVER_ROLES.contains(m.getUser().getRole()))
                .forEach(m -> mine.add(m.getProject()));

        if (mine.isEmpty()) {
            return List.of();
        }
        return joinRequests.findByProjectInAndStatusOrderByRequestedAtAsc(mine, JoinStatus.PENDING)
                .stream().map(JoinRequestDto::from).toList();
    }

    /** Pending join requests for one specific project (opened from the project page). */
    @GetMapping("/{id}/join-requests")
    public List<JoinRequestDto> projectPendingRequests(@PathVariable long id, Authentication auth) {
        User admin = access.requireUser(auth);
        access.requireAdmin(admin);
        Project project = access.requireAccess(id, admin);
        return joinRequests.findByProjectAndStatusOrderByRequestedAtAsc(project, JoinStatus.PENDING)
                .stream().map(JoinRequestDto::from).toList();
    }

    /** Approve a join request: the requester becomes a project member. */
    @PostMapping("/join-requests/{id}/approve")
    public void approve(@PathVariable long id, Authentication auth) {
        decide(id, auth, JoinStatus.ACCEPTED);
    }

    /** Reject a join request: the user can ask again later. */
    @PostMapping("/join-requests/{id}/reject")
    public void reject(@PathVariable long id, Authentication auth) {
        decide(id, auth, JoinStatus.REJECTED);
    }

    private void decide(long id, Authentication auth, JoinStatus decision) {
        User admin = access.requireUser(auth);
        access.requireAdmin(admin);
        taskflow.model.JoinRequest jr = joinRequests.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Join request not found"));
        if (!canManage(admin, jr.getProject())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only this project's admins can handle requests");
        }
        if (jr.getStatus() != JoinStatus.PENDING) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "This request was already handled");
        }
        jr.setStatus(decision);
        joinRequests.save(jr);
        if (decision == JoinStatus.ACCEPTED) {
            joinProject(jr.getProject(), jr.getUser());
            // the approved member also gets write access to the (possibly
            // private) GitHub repository, using their own GitHub account
            grantRepoAccess(jr.getProject(), jr.getUser());
        }
    }

    /**
     * Gives an approved member's own GitHub account push access to the
     * project's repository (private repos included): the project's stored
     * token invites them as a collaborator, and their own token accepts the
     * invitation — so issues and pull requests they create are attributed to
     * THEIR account. GitHub problems must never break the approval itself,
     * so any failure here is silently ignored (the member still has project
     * access, and issue/PR creation falls back to the project token).
     */
    private void grantRepoAccess(Project project, User member) {
        try {
            if (!hasText(project.getGithubToken())) {
                return;
            }
            // the member's GitHub login: prefer their ACTIVE account, else the newest linked one
            List<LinkedGithubAccount> githubAccounts = linkedAccounts.findByUserOrderByConnectedAtAsc(member).stream()
                    .filter(a -> LinkedGithubAccount.GITHUB.equals(a.getProvider()))
                    .filter(a -> hasText(a.getToken()))
                    .toList();
            LinkedGithubAccount gh = githubAccounts.stream()
                    .filter(a -> a.getToken().equals(member.getGithubToken()))
                    .findFirst()
                    .orElse(githubAccounts.isEmpty() ? null : githubAccounts.get(githubAccounts.size() - 1));
            if (gh == null) {
                return; // no linked GitHub account — nothing to attribute issues to
            }
            gitHub.inviteCollaborator(project.getRepoOwner(), project.getRepoName(),
                    project.getGithubToken(), gh.getUsername());
            gitHub.acceptRepoInvitation(gh.getToken(), project.getRepoOwner(), project.getRepoName());
        } catch (Exception ignored) {
            // never block the approval on GitHub problems
        }
    }

    /** Creator of the project, or a member with an admin-side role. */
    private boolean canManage(User admin, Project project) {
        if (project.getCreatedBy().getId().equals(admin.getId())) {
            return true;
        }
        return members.findByProjectAndUser(project, admin)
                .map(m -> APPROVER_ROLES.contains(m.getUser().getRole()))
                .orElse(false);
    }

    @GetMapping("/{id}")
    public ProjectDto details(@PathVariable long id, Authentication auth) {
        Project project = access.requireAccess(id, access.requireUser(auth));
        return ProjectDto.from(project, (int) members.countByProject(project));
    }

    /** Team members of the project (used for @mention popups). */
    @GetMapping("/{id}/members")
    public List<MemberDto> members(@PathVariable long id, Authentication auth) {
        Project project = access.requireAccess(id, access.requireUser(auth));
        return members.findByProject(project).stream()
                .map(m -> MemberDto.from(m.getUser()))
                .toList();
    }

    /** Admin/lead/manager: change the project's invite code. */
    @PutMapping("/{id}/invite-code")
    public ProjectDto changeInviteCode(@PathVariable long id, Authentication auth) {
        User user = access.requireUser(auth);
        access.requireAdmin(user);
        // fresh copy: this request modifies and saves the project
        Project project = access.requireFreshAccess(id, user);
        if (!canManage(user, project)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                    "Only this project's creator or leads can change the invite code");
        }
        String newCode = generateUniqueCode();
        project.setInviteCode(newCode);
        projects.save(project);
        access.evictProject(id);
        return ProjectDto.from(project, (int) members.countByProject(project));
    }

    /** Remove a teammate from the project (admins only; the creator cannot be removed). */
    @DeleteMapping("/{id}/members/{userId}")
    public void removeMember(@PathVariable long id, @PathVariable long userId, Authentication auth) {
        User admin = access.requireUser(auth);
        access.requireAdmin(admin);
        Project project = access.requireAccess(id, admin);

        if (project.getCreatedBy().getId().equals(userId)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "The project creator cannot be removed");
        }
        ProjectMember member = members.findByProjectAndUser(project, users.findById(userId)
                        .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found")))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "This user is not a member"));
        members.delete(member);
        access.evictAccess(id, userId);
    }

    @GetMapping("/{id}/issues")
    public List<IssueDto> issues(@PathVariable long id, Authentication auth) {
        User user = access.requireUser(auth);
        Project project = access.requireAccess(id, user);
        return readWithFallback(user, project,
                () -> gitHub.listIssues(project.getRepoOwner(), project.getRepoName(), project.getGithubToken()),
                () -> gitHub.listIssues(project.getRepoOwner(), project.getRepoName(), user.getGithubToken()));
    }

    /** Single issue (used when someone clicks #123 in the chat). */
    @GetMapping("/{id}/issues/{number}")
    public IssueDto issue(@PathVariable long id, @PathVariable long number, Authentication auth) {
        User user = access.requireUser(auth);
        Project project = access.requireAccess(id, user);
        return readWithFallback(user, project,
                () -> gitHub.getIssue(project.getRepoOwner(), project.getRepoName(), number, project.getGithubToken()),
                () -> gitHub.getIssue(project.getRepoOwner(), project.getRepoName(), number, user.getGithubToken()));
    }

    /** Create a new issue in the project's repo (any team member). */
    @PostMapping("/{id}/issues")
    public IssueDto createIssue(@PathVariable long id, @Valid @RequestBody CreateIssueRequest request,
                                Authentication auth) {
        User user = access.requireUser(auth);
        Project project = access.requireAccess(id, user);
        String title = request.title().trim();
        String body = request.body() == null ? "" : request.body().trim();
        List<String> labels = cleanLabels(request.labels());
        return withProjectFallback(user, project,
                () -> gitHub.createIssue(project.getRepoOwner(), project.getRepoName(), user.getGithubToken(), title, body, labels),
                () -> gitHub.createIssue(project.getRepoOwner(), project.getRepoName(), project.getGithubToken(), title, body, labels));
    }

    /** Comments on one issue (oldest first). */
    @GetMapping("/{id}/issues/{number}/comments")
    public List<CommentDto> issueComments(@PathVariable long id, @PathVariable long number,
                                          Authentication auth) {
        User user = access.requireUser(auth);
        Project project = access.requireAccess(id, user);
        return readWithFallback(user, project,
                () -> gitHub.listIssueComments(project.getRepoOwner(), project.getRepoName(), number, project.getGithubToken()),
                () -> gitHub.listIssueComments(project.getRepoOwner(), project.getRepoName(), number, user.getGithubToken()));
    }

    /** Add a comment to an issue. */
    @PostMapping("/{id}/issues/{number}/comments")
    public CommentDto addIssueComment(@PathVariable long id, @PathVariable long number,
                                      @Valid @RequestBody CreateCommentRequest request,
                                      Authentication auth) {
        User user = access.requireUser(auth);
        Project project = access.requireAccess(id, user);
        String body = request.body().trim();
        return withProjectFallback(user, project,
                () -> gitHub.addIssueComment(project.getRepoOwner(), project.getRepoName(), number,
                        user.getGithubToken(), body),
                () -> gitHub.addIssueComment(project.getRepoOwner(), project.getRepoName(), number,
                        project.getGithubToken(), body));
    }

    /** Edit an issue: close/reopen, change title/body, or replace labels. */
    @PatchMapping("/{id}/issues/{number}")
    public IssueDto updateIssue(@PathVariable long id, @PathVariable long number,
                                @RequestBody UpdateIssueRequest request, Authentication auth) {
        User user = access.requireUser(auth);
        Project project = access.requireAccess(id, user);
        String state = request.state();
        if (state != null && !state.equals("open") && !state.equals("closed")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "state must be open or closed");
        }
        String title = request.title() == null ? null : request.title().trim();
        if (title != null && title.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "The title cannot be empty");
        }
        String body = request.body();
        List<String> labels = cleanLabels(request.labels());
        return withProjectFallback(user, project,
                () -> gitHub.updateIssue(project.getRepoOwner(), project.getRepoName(), number,
                        user.getGithubToken(), state, title, body, labels),
                () -> gitHub.updateIssue(project.getRepoOwner(), project.getRepoName(), number,
                        project.getGithubToken(), state, title, body, labels));
    }

    /** Delete an issue (GitHub also removes its comments). */
    @DeleteMapping("/{id}/issues/{number}")
    public void deleteIssue(@PathVariable long id, @PathVariable long number, Authentication auth) {
        User user = access.requireUser(auth);
        Project project = access.requireAccess(id, user);
        withProjectFallback(user, project,
                () -> {
                    gitHub.deleteIssue(project.getRepoOwner(), project.getRepoName(), number, user.getGithubToken());
                    return null;
                },
                () -> {
                    gitHub.deleteIssue(project.getRepoOwner(), project.getRepoName(), number, project.getGithubToken());
                    return null;
                });
    }

    /** Labels available in the project's repository. */
    @GetMapping("/{id}/labels")
    public List<RepoLabelDto> labels(@PathVariable long id, Authentication auth) {
        User user = access.requireUser(auth);
        Project project = access.requireAccess(id, user);
        return readWithFallback(user, project,
                () -> gitHub.listLabels(project.getRepoOwner(), project.getRepoName(), project.getGithubToken()),
                () -> gitHub.listLabels(project.getRepoOwner(), project.getRepoName(), user.getGithubToken()));
    }

    /** Branches of the project's repo (for the pull-request form). */
    @GetMapping("/{id}/branches")
    public List<BranchDto> branches(@PathVariable long id, Authentication auth) {
        User user = access.requireUser(auth);
        Project project = access.requireAccess(id, user);
        return readWithFallback(user, project,
                () -> gitHub.listBranches(project.getRepoOwner(), project.getRepoName(), project.getGithubToken()),
                () -> gitHub.listBranches(project.getRepoOwner(), project.getRepoName(), user.getGithubToken()));
    }

    // ------------------------------------------------------------------
    // GitHub Actions (workflow runs, manually triggered from this app)
    // ------------------------------------------------------------------

    /** Actions workflows defined in the project's repo. */
    @GetMapping("/{id}/actions/workflows")
    public List<WorkflowDto> workflows(@PathVariable long id, Authentication auth) {
        User user = access.requireUser(auth);
        Project project = access.requireAccess(id, user);
        return readWithFallback(user, project,
                () -> gitHub.listWorkflows(project.getRepoOwner(), project.getRepoName(), project.getGithubToken()),
                () -> gitHub.listWorkflows(project.getRepoOwner(), project.getRepoName(), user.getGithubToken()));
    }

    /** Recent Actions runs for the project's repo (newest first). */
    @GetMapping("/{id}/actions/runs")
    public List<WorkflowRunDto> actionRuns(@PathVariable long id, Authentication auth) {
        User user = access.requireUser(auth);
        Project project = access.requireAccess(id, user);
        return readWithFallback(user, project,
                () -> gitHub.listWorkflowRuns(project.getRepoOwner(), project.getRepoName(), project.getGithubToken()),
                () -> gitHub.listWorkflowRuns(project.getRepoOwner(), project.getRepoName(), user.getGithubToken()));
    }

    /** Run a workflow manually on the chosen branch (workflow_dispatch). */
    @PostMapping("/{id}/actions/workflows/{workflowId}/dispatch")
    public void dispatchWorkflow(@PathVariable long id, @PathVariable long workflowId,
                                 @Valid @RequestBody DispatchWorkflowRequest request,
                                 Authentication auth) {
        User user = access.requireUser(auth);
        Project project = access.requireAccess(id, user);
        String ref = request.ref().trim();
        withProjectFallback(user, project,
                () -> {
                    gitHub.dispatchWorkflow(project.getRepoOwner(), project.getRepoName(),
                            user.getGithubToken(), workflowId, ref);
                    return null;
                },
                () -> {
                    gitHub.dispatchWorkflow(project.getRepoOwner(), project.getRepoName(),
                            project.getGithubToken(), workflowId, ref);
                    return null;
                });
    }

    /** Cancel a queued or running workflow run. */
    @PostMapping("/{id}/actions/runs/{runId}/cancel")
    public void cancelWorkflowRun(@PathVariable long id, @PathVariable long runId, Authentication auth) {
        User user = access.requireUser(auth);
        Project project = access.requireAccess(id, user);
        withProjectFallback(user, project,
                () -> {
                    gitHub.cancelWorkflowRun(project.getRepoOwner(), project.getRepoName(),
                            user.getGithubToken(), runId);
                    return null;
                },
                () -> {
                    gitHub.cancelWorkflowRun(project.getRepoOwner(), project.getRepoName(),
                            project.getGithubToken(), runId);
                    return null;
                });
    }

    /** Re-run a finished workflow run. */
    @PostMapping("/{id}/actions/runs/{runId}/rerun")
    public void rerunWorkflowRun(@PathVariable long id, @PathVariable long runId, Authentication auth) {
        User user = access.requireUser(auth);
        Project project = access.requireAccess(id, user);
        withProjectFallback(user, project,
                () -> {
                    gitHub.rerunWorkflowRun(project.getRepoOwner(), project.getRepoName(),
                            user.getGithubToken(), runId);
                    return null;
                },
                () -> {
                    gitHub.rerunWorkflowRun(project.getRepoOwner(), project.getRepoName(),
                            project.getGithubToken(), runId);
                    return null;
                });
    }

    /** Enable a workflow so it can run again. */
    @PostMapping("/{id}/actions/workflows/{workflowId}/enable")
    public void enableWorkflow(@PathVariable long id, @PathVariable long workflowId, Authentication auth) {
        setWorkflowEnabled(id, workflowId, true, auth);
    }

    /** Disable a workflow (manual and event triggers are blocked). */
    @PostMapping("/{id}/actions/workflows/{workflowId}/disable")
    public void disableWorkflow(@PathVariable long id, @PathVariable long workflowId, Authentication auth) {
        setWorkflowEnabled(id, workflowId, false, auth);
    }

    private void setWorkflowEnabled(long id, long workflowId, boolean enabled, Authentication auth) {
        User user = access.requireUser(auth);
        Project project = access.requireAccess(id, user);
        withProjectFallback(user, project,
                () -> {
                    gitHub.setWorkflowEnabled(project.getRepoOwner(), project.getRepoName(),
                            user.getGithubToken(), workflowId, enabled);
                    return null;
                },
                () -> {
                    gitHub.setWorkflowEnabled(project.getRepoOwner(), project.getRepoName(),
                            project.getGithubToken(), workflowId, enabled);
                    return null;
                });
    }

    /** Delete a workflow run and its logs. */
    @DeleteMapping("/{id}/actions/runs/{runId}")
    public void deleteActionRun(@PathVariable long id, @PathVariable long runId, Authentication auth) {
        User user = access.requireUser(auth);
        Project project = access.requireAccess(id, user);
        withProjectFallback(user, project,
                () -> {
                    gitHub.deleteWorkflowRun(project.getRepoOwner(), project.getRepoName(),
                            user.getGithubToken(), runId);
                    return null;
                },
                () -> {
                    gitHub.deleteWorkflowRun(project.getRepoOwner(), project.getRepoName(),
                            project.getGithubToken(), runId);
                    return null;
                });
    }

    /** Open a pull request in the project's repo (any team member). */
    @PostMapping("/{id}/pulls")
    public PullDto createPull(@PathVariable long id, @Valid @RequestBody CreatePullRequest request,
                              Authentication auth) {
        User user = access.requireUser(auth);
        Project project = access.requireAccess(id, user);
        String title = request.title().trim();
        String head = request.head().trim();
        String base = request.base().trim();
        String body = request.body() == null ? "" : request.body().trim();
        boolean draft = Boolean.TRUE.equals(request.draft());
        List<String> labels = cleanLabels(request.labels());
        return withProjectFallback(user, project,
                () -> gitHub.createPull(project.getRepoOwner(), project.getRepoName(), user.getGithubToken(), title, head, base, body, draft, labels),
                () -> gitHub.createPull(project.getRepoOwner(), project.getRepoName(), project.getGithubToken(), title, head, base, body, draft, labels));
    }

    /** Comments on a pull request (GitHub serves PR comments from the issues endpoint). */
    @GetMapping("/{id}/pulls/{number}/comments")
    public List<CommentDto> pullComments(@PathVariable long id, @PathVariable long number,
                                         Authentication auth) {
        User user = access.requireUser(auth);
        Project project = access.requireAccess(id, user);
        return readWithFallback(user, project,
                () -> gitHub.listIssueComments(project.getRepoOwner(), project.getRepoName(), number, project.getGithubToken()),
                () -> gitHub.listIssueComments(project.getRepoOwner(), project.getRepoName(), number, user.getGithubToken()));
    }

    /** Add a comment to a pull request. */
    @PostMapping("/{id}/pulls/{number}/comments")
    public CommentDto addPullComment(@PathVariable long id, @PathVariable long number,
                                     @Valid @RequestBody CreateCommentRequest request,
                                     Authentication auth) {
        User user = access.requireUser(auth);
        Project project = access.requireAccess(id, user);
        String body = request.body().trim();
        return withProjectFallback(user, project,
                () -> gitHub.addIssueComment(project.getRepoOwner(), project.getRepoName(), number,
                        user.getGithubToken(), body),
                () -> gitHub.addIssueComment(project.getRepoOwner(), project.getRepoName(), number,
                        project.getGithubToken(), body));
    }

    /** Reviews submitted on a pull request. */
    @GetMapping("/{id}/pulls/{number}/reviews")
    public List<ReviewDto> pullReviews(@PathVariable long id, @PathVariable long number,
                                       Authentication auth) {
        User user = access.requireUser(auth);
        Project project = access.requireAccess(id, user);
        return readWithFallback(user, project,
                () -> gitHub.listReviews(project.getRepoOwner(), project.getRepoName(), number, project.getGithubToken()),
                () -> gitHub.listReviews(project.getRepoOwner(), project.getRepoName(), number, user.getGithubToken()));
    }

    /** Submit a review: APPROVE, REQUEST_CHANGES or COMMENT. */
    @PostMapping("/{id}/pulls/{number}/reviews")
    public ReviewDto submitReview(@PathVariable long id, @PathVariable long number,
                                  @Valid @RequestBody CreateReviewRequest request,
                                  Authentication auth) {
        User user = access.requireUser(auth);
        Project project = access.requireAccess(id, user);
        String event = request.event().trim().toUpperCase();
        if (!Set.of("APPROVE", "REQUEST_CHANGES", "COMMENT").contains(event)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "event must be APPROVE, REQUEST_CHANGES or COMMENT");
        }
        String body = request.body() == null ? "" : request.body().trim();
        String reviewEvent = event;
        return withProjectFallback(user, project,
                () -> gitHub.submitReview(project.getRepoOwner(), project.getRepoName(), number,
                        user.getGithubToken(), reviewEvent, body),
                () -> gitHub.submitReview(project.getRepoOwner(), project.getRepoName(), number,
                        project.getGithubToken(), reviewEvent, body));
    }

    /** Merge an open pull request (merge commit, squash or rebase). */
    @PostMapping("/{id}/pulls/{number}/merge")
    public void mergePull(@PathVariable long id, @PathVariable long number,
                          @RequestBody(required = false) MergePullRequest request,
                          Authentication auth) {
        User user = access.requireUser(auth);
        Project project = access.requireAccess(id, user);
        String method = request == null || request.mergeMethod() == null || request.mergeMethod().isBlank()
                ? "merge" : request.mergeMethod().trim().toLowerCase();
        if (!Set.of("merge", "squash", "rebase").contains(method)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "mergeMethod must be merge, squash or rebase");
        }
        String mergeMethod = method;
        withProjectFallback(user, project,
                () -> {
                    gitHub.mergePull(project.getRepoOwner(), project.getRepoName(), number,
                            user.getGithubToken(), mergeMethod);
                    return null;
                },
                () -> {
                    gitHub.mergePull(project.getRepoOwner(), project.getRepoName(), number,
                            project.getGithubToken(), mergeMethod);
                    return null;
                });
    }

    /** Edit a pull request: close/reopen, change title/body. */
    @PatchMapping("/{id}/pulls/{number}")
    public PullDto updatePull(@PathVariable long id, @PathVariable long number,
                              @RequestBody UpdatePullRequest request, Authentication auth) {
        User user = access.requireUser(auth);
        Project project = access.requireAccess(id, user);
        String state = request.state();
        if (state != null && !state.equals("open") && !state.equals("closed")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "state must be open or closed");
        }
        String title = request.title() == null ? null : request.title().trim();
        if (title != null && title.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "The title cannot be empty");
        }
        String body = request.body();
        List<String> labels = cleanLabels(request.labels());
        return withProjectFallback(user, project,
                () -> gitHub.updatePull(project.getRepoOwner(), project.getRepoName(), number,
                        user.getGithubToken(), state, title, body, labels),
                () -> gitHub.updatePull(project.getRepoOwner(), project.getRepoName(), number,
                        project.getGithubToken(), state, title, body, labels));
    }

    /**
     * Creates issues / pull requests with the acting user's own GitHub token so
     * GitHub attributes them to that account. If that token is dead (expired /
     * revoked) or lacks access to the project's repo, it transparently retries
     * with the project's stored token so the team member is never blocked.
     */
    private <T> T withProjectFallback(User user, Project project,
                                      java.util.function.Supplier<T> withUserToken,
                                      java.util.function.Supplier<T> withProjectToken) {
        if (user.getGithubToken() == null || user.getGithubToken().isBlank()) {
            return withProjectToken.get();
        }
        try {
            return withUserToken.get();
        } catch (ResponseStatusException e) {
            if (retryWithFallback(e) && hasText(project.getGithubToken())) {
                return withProjectToken.get();
            }
            throw e;
        }
    }

    /**
     * Reads (issue / pull request / branch lists) normally use the project's
     * stored token. If that token is dead or lacks access, they transparently
     * retry with the acting member's own GitHub token — so the list keeps
     * working for members even when the project's connection broke.
     */
    private <T> T readWithFallback(User user, Project project,
                                   java.util.function.Supplier<T> withProjectToken,
                                   java.util.function.Supplier<T> withUserToken) {
        if (project.getGithubToken() == null || project.getGithubToken().isBlank()) {
            return withUserToken.get();
        }
        try {
            return withProjectToken.get();
        } catch (ResponseStatusException e) {
            if (retryWithFallback(e) && hasText(user.getGithubToken())) {
                return withUserToken.get();
            }
            throw e;
        }
    }

    /** Fall back when GitHub rejected the token (400) or lacks repo access (403). */
    private boolean retryWithFallback(ResponseStatusException e) {
        return e.getStatusCode() == HttpStatus.BAD_REQUEST || e.getStatusCode() == HttpStatus.FORBIDDEN;
    }

    private boolean hasText(String s) {
        return s != null && !s.isBlank();
    }

    /** The user counts as GitHub-connected when any linked GitHub account has a token. */
    private boolean hasGithubToken(User user) {
        if (hasText(user.getGithubToken())) {
            return true;
        }
        return linkedAccounts.findByUserOrderByConnectedAtAsc(user).stream()
                .anyMatch(a -> (a.getProvider() == null || LinkedGithubAccount.GITHUB.equals(a.getProvider()))
                        && hasText(a.getToken()));
    }

    @GetMapping("/{id}/pulls")
    public List<PullDto> pulls(@PathVariable long id, Authentication auth) {
        User user = access.requireUser(auth);
        Project project = access.requireAccess(id, user);
        return readWithFallback(user, project,
                () -> gitHub.listPulls(project.getRepoOwner(), project.getRepoName(), project.getGithubToken()),
                () -> gitHub.listPulls(project.getRepoOwner(), project.getRepoName(), user.getGithubToken()));
    }

    /** Trim + de-duplicate label names; rejects blank entries. */
    private List<String> cleanLabels(List<String> labels) {
        if (labels == null) {
            return null;
        }
        if (labels.stream().anyMatch(l -> l == null || l.isBlank())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Label names cannot be empty");
        }
        return labels.stream().map(String::trim).distinct().toList();
    }

    private void joinProject(Project project, User user) {
        if (!members.existsByProject_IdAndUser_Id(project.getId(), user.getId())) {
            ProjectMember member = new ProjectMember();
            member.setProject(project);
            member.setUser(user);
            members.save(member);
        }
    }

    private String generateUniqueCode() {
        for (int attempt = 0; attempt < 50; attempt++) {
            StringBuilder sb = new StringBuilder(CODE_LENGTH);
            for (int i = 0; i < CODE_LENGTH; i++) {
                sb.append(CODE_ALPHABET.charAt(random.nextInt(CODE_ALPHABET.length())));
            }
            String code = sb.toString();
            if (projects.findByInviteCodeIgnoreCase(code).isEmpty()) {
                return code;
            }
        }
        throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Could not generate a unique code");
    }
}
