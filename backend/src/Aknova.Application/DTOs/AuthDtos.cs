using System.ComponentModel.DataAnnotations;

namespace Aknova.Application.DTOs;

public sealed record RegisterBusinessRequest(
    [Required, MaxLength(150)] string BusinessName,
    [Required, MaxLength(120)] string OwnerName,
    [Required, EmailAddress, MaxLength(180)] string Email,
    [Required, MaxLength(25)] string Phone,
    [Required, MaxLength(80)] string City,
    [Required, MaxLength(80)] string State,
    [Required, MinLength(8), MaxLength(100)] string Password,
    bool IsGstRegistered = false,
    [MaxLength(20)] string? Gstin = null,
    [MaxLength(30)] string? PlanCode = "STARTER",
    [MaxLength(30)] string? StarterPackCode = null
);

public sealed record LoginRequest(
    [Required, EmailAddress] string Email,
    [Required] string Password
);

public sealed record AuthResponse(
    string AccessToken,
    UserProfileDto User,
    string? RefreshToken = null
);

public sealed record UserProfileDto(
    Guid Id,
    Guid? BusinessId,
    string? BusinessName,
    string FullName,
    string Email,
    string Phone,
    IReadOnlyList<string> Roles,
    IReadOnlyList<string>? Permissions = null,
    bool EmailVerified = true,
    Guid? AssignedBranchId = null,
    string? AssignedBranchName = null,
    IReadOnlyList<string>? DisabledModules = null
);

public sealed record ChangeOwnPasswordRequest(
    [Required] string CurrentPassword,
    [Required, MinLength(8), MaxLength(100)] string NewPassword
);

public sealed record SetCounterPinRequest(
    [Required, RegularExpression(@"^\d{4,6}$", ErrorMessage = "Counter PIN must be 4 to 6 digits.")] string Pin
);

public sealed record QuickSwitchCounterRequest(
    [Required] Guid UserId,
    [Required, MinLength(4), MaxLength(6)] string Pin
);

public sealed record ForgotPasswordRequest(
    [Required, EmailAddress, MaxLength(180)] string Email
);

public sealed record ForgotPasswordResponse(
    string Message,
    string? DevResetCode = null
);

public sealed record ResetPasswordRequest(
    [Required, EmailAddress, MaxLength(180)] string Email,
    [Required, MaxLength(64)] string ResetCode,
    [Required, MinLength(8), MaxLength(100)] string NewPassword
);

public sealed record RefreshTokenRequest(
    string? RefreshToken = null
);

public sealed record VerifyEmailRequest(
    [Required, MaxLength(64)] string Code
);

public sealed record VerificationCodeResponse(
    string Message,
    string? DevVerificationCode = null
);

