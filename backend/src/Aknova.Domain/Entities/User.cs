using Aknova.Domain.Common;

namespace Aknova.Domain.Entities;

public class User : BaseEntity
{
    public Guid? BusinessId { get; set; }
    public Guid? AssignedBranchId { get; set; }
    public string FullName { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string PasswordHash { get; set; } = string.Empty;
    public bool IsActive { get; set; } = true;
    public bool EmailVerified { get; set; } = true;
    public string? VerificationCodeHash { get; set; }
    public DateTime? VerificationExpiresAt { get; set; }
    public int TokenVersion { get; set; } = 1;
    public string? CounterPinHash { get; set; }
    public string? PasswordResetTokenHash { get; set; }
    public DateTime? PasswordResetExpiresAt { get; set; }
    public DateTime? LastLoginAt { get; set; }

    public Business? Business { get; set; }
    public Branch? AssignedBranch { get; set; }
    public ICollection<UserRole> UserRoles { get; set; } = new List<UserRole>();
}

