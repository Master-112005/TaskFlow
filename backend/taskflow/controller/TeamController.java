package taskflow.controller;

import taskflow.dto.ProjectDtos.MemberDto;
import taskflow.dto.ProjectDtos.TeamLeadDto;
import taskflow.model.Project;
import taskflow.model.ProjectMember;
import taskflow.model.Role;
import taskflow.model.User;
import taskflow.model.UserType;
import taskflow.repository.ProjectMemberRepository;
import taskflow.repository.ProjectRepository;
import taskflow.repository.UserRepository;
import taskflow.service.AccessService;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Team panel for managers: every team lead on the left and, for the selected
 * lead, all the normal-user members working in the lead's projects on the right.
 */
@RestController
@RequestMapping("/api/team")
public class TeamController {

    private final UserRepository users;
    private final ProjectRepository projects;
    private final ProjectMemberRepository members;
    private final AccessService access;

    public TeamController(UserRepository users, ProjectRepository projects,
                          ProjectMemberRepository members, AccessService access) {
        this.users = users;
        this.projects = projects;
        this.members = members;
        this.access = access;
    }

    /**
     * All team leads, with how many projects and members each one has.
     * Three queries in total (leads, their projects, those projects' members)
     * instead of several per lead.
     */
    @GetMapping("/leads")
    public List<TeamLeadDto> leads(Authentication auth) {
        User me = access.requireUser(auth);
        requirePanelAccess(me);

        List<User> leads = users.findByRole(Role.TEAM_LEAD);
        if (leads.isEmpty()) {
            return List.of();
        }
        List<Project> allProjects = projects.findByCreatedByIn(leads);

        Map<Long, List<Project>> projectsByLead = new HashMap<>();
        for (Project p : allProjects) {
            projectsByLead.computeIfAbsent(p.getCreatedBy().getId(), k -> new ArrayList<>()).add(p);
        }
        Map<Long, List<ProjectMember>> membersByProject = new HashMap<>();
        if (!allProjects.isEmpty()) {
            for (ProjectMember m : members.findByProjectIn(allProjects)) {
                membersByProject.computeIfAbsent(m.getProject().getId(), k -> new ArrayList<>()).add(m);
            }
        }

        List<TeamLeadDto> result = new ArrayList<>();
        for (User lead : leads) {
            List<Project> leadProjects = projectsByLead.getOrDefault(lead.getId(), List.of());
            Set<Long> normalMemberIds = new HashSet<>();
            for (Project p : leadProjects) {
                for (ProjectMember m : membersByProject.getOrDefault(p.getId(), List.of())) {
                    if (m.getUser().getUserType() == UserType.NORMAL) {
                        normalMemberIds.add(m.getUser().getId());
                    }
                }
            }
            result.add(new TeamLeadDto(
                    lead.getId(), lead.getName(), lead.getEmail(), lead.getRole().name(), lead.getAvatar(),
                    leadProjects.size(), normalMemberIds.size()));
        }
        return result;
    }

    /**
     * Members under the team leads. With ?leadId={id} only that lead's members are
     * returned; without it, the members of every team lead (the default view).
     */
    @GetMapping("/members")
    public List<MemberDto> members(@RequestParam(required = false) Long leadId, Authentication auth) {
        User me = access.requireUser(auth);
        requirePanelAccess(me);

        List<Project> scope;
        if (leadId != null) {
            User lead = users.findById(leadId)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Team lead not found"));
            if (lead.getRole() != Role.TEAM_LEAD) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "This user is not a team lead");
            }
            scope = projects.findByCreatedByOrderByCreatedAtDesc(lead);
        } else {
            List<User> leads = users.findByRole(Role.TEAM_LEAD);
            scope = leads.isEmpty() ? List.of() : projects.findByCreatedByIn(leads);
        }
        return collectMembers(scope).stream().map(MemberDto::from).toList();
    }

    /** Distinct normal-user members of the given projects (one query). */
    private List<User> collectMembers(List<Project> scope) {
        if (scope.isEmpty()) {
            return List.of();
        }
        Map<Long, User> result = new LinkedHashMap<>();
        for (ProjectMember m : members.findByProjectIn(scope)) {
            if (m.getUser().getUserType() == UserType.NORMAL) {
                result.putIfAbsent(m.getUser().getId(), m.getUser());
            }
        }
        return new ArrayList<>(result.values());
    }

    private void requirePanelAccess(User me) {
        if (me.getRole() != Role.MANAGER && me.getRole() != Role.ADMIN) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only managers can open the team panel");
        }
    }
}
