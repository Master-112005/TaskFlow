package taskflow.dto;

import taskflow.model.User;
import jakarta.validation.constraints.*;

import java.time.Instant;

public class AuthDtos {

    public record RegisterRequest(
            @NotBlank @Size(max = 100) String name,
            @NotBlank @Email @Size(max = 254) String email,
            @NotBlank @Size(min = 6, max = 100) String password,
            @NotBlank @Size(max = 20) String userType,
            @NotBlank @Size(max = 40) String role) {
    }

    public record LoginRequest(
            @NotBlank @Email @Size(max = 254) String email,
            @NotBlank @Size(max = 200) String password) {
    }

    /** Profile edit: name is required; password change is optional but needs the current password. */
    public record UpdateProfileRequest(
            @NotBlank @Size(max = 100) String name,
            @Size(max = 200) String currentPassword,
            @Size(min = 6, max = 100, message = "New password must be 6-100 characters") String newPassword,
            @Size(max = 16) String avatar,
            @Size(max = 16) String status) {
    }

    public record ProfileDto(Long id, String name, String email, String userType, String role,
                             boolean githubConnected, Instant createdAt, String avatar, String status) {
        public static ProfileDto from(User u) {
            return new ProfileDto(u.getId(), u.getName(), u.getEmail(),
                    u.getUserType().name(), u.getRole().name(), u.getGithubToken() != null,
                    u.getCreatedAt(), u.getAvatar(), u.getStatus());
        }
    }

    public record AuthResponse(String token, ProfileDto user) {
    }
}
