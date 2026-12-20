package taskflow.model;

public enum Role {
    // Normal users (team members: frontend, backend, testing, DevOps)
    FRONTEND_DEVELOPER,
    BACKEND_DEVELOPER,
    TESTER,
    DEV_TEAM,
    // Admin users (team leaders, admins, managers)
    TEAM_LEAD,
    ADMIN,
    MANAGER
}
