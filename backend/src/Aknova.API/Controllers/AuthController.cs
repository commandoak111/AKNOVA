using Aknova.Application.DTOs;
using Aknova.Application.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Aknova.API.Controllers;

[ApiController]
[Route("api/auth")]
public sealed class AuthController(IAuthService authService) : ControllerBase
{
    private const string RefreshCookieName = "aknova_refresh_token";

    [HttpPost("register-business")]
    [AllowAnonymous]
    [EnableRateLimiting("auth-strict")]
    [ProducesResponseType<AuthResponse>(StatusCodes.Status201Created)]
    public async Task<ActionResult<AuthResponse>> RegisterBusiness(
        [FromBody] RegisterBusinessRequest request,
        CancellationToken ct)
    {
        var result = await authService.RegisterBusinessAsync(request, ct);
        SetRefreshCookie(result.RefreshToken);
        return CreatedAtAction(nameof(Me), result);
    }

    [HttpPost("login")]
    [AllowAnonymous]
    [EnableRateLimiting("auth-strict")]
    [ProducesResponseType<AuthResponse>(StatusCodes.Status200OK)]
    public async Task<ActionResult<AuthResponse>> Login(
        [FromBody] LoginRequest request,
        CancellationToken ct)
    {
        var result = await authService.LoginAsync(request, ct);
        SetRefreshCookie(result.RefreshToken);
        return Ok(result);
    }

    [HttpPost("demo-login")]
    [AllowAnonymous]
    [EnableRateLimiting("auth-strict")]
    [ProducesResponseType<AuthResponse>(StatusCodes.Status200OK)]
    public async Task<ActionResult<AuthResponse>> DemoLogin(CancellationToken ct)
    {
        var result = await authService.DemoLoginAsync(ct);
        SetRefreshCookie(result.RefreshToken);
        return Ok(result);
    }

    [HttpGet("me")]
    [Authorize]
    [ProducesResponseType<UserProfileDto>(StatusCodes.Status200OK)]
    public async Task<ActionResult<UserProfileDto>> Me(CancellationToken ct)
    {
        var profile = await authService.GetCurrentUserAsync(ct);
        return Ok(profile);
    }

    [HttpPost("change-password")]
    [Authorize]
    [ProducesResponseType<AuthResponse>(StatusCodes.Status200OK)]
    public async Task<ActionResult<AuthResponse>> ChangePassword(
        [FromBody] ChangeOwnPasswordRequest request,
        CancellationToken ct)
    {
        var result = await authService.ChangeOwnPasswordAsync(request, ct);
        SetRefreshCookie(result.RefreshToken);
        return Ok(result);
    }

    [HttpPost("set-pin")]
    [Authorize]
    public async Task<IActionResult> SetCounterPin([FromBody] SetCounterPinRequest request, CancellationToken ct)
    {
        await authService.SetOwnCounterPinAsync(request, ct);
        return NoContent();
    }

    [HttpPost("quick-switch")]
    [Authorize]
    [EnableRateLimiting("auth-strict")]
    [ProducesResponseType<AuthResponse>(StatusCodes.Status200OK)]
    public async Task<ActionResult<AuthResponse>> QuickSwitchCounter(
        [FromBody] QuickSwitchCounterRequest request,
        CancellationToken ct)
    {
        var result = await authService.QuickSwitchCounterAsync(request, ct);
        SetRefreshCookie(result.RefreshToken);
        return Ok(result);
    }

    [HttpPost("forgot-password")]
    [AllowAnonymous]
    [EnableRateLimiting("auth-strict")]
    [ProducesResponseType<ForgotPasswordResponse>(StatusCodes.Status200OK)]
    public async Task<ActionResult<ForgotPasswordResponse>> ForgotPassword(
        [FromBody] ForgotPasswordRequest request,
        CancellationToken ct)
        => Ok(await authService.ForgotPasswordAsync(request, ct));

    [HttpPost("reset-password")]
    [AllowAnonymous]
    [EnableRateLimiting("auth-strict")]
    [ProducesResponseType<AuthResponse>(StatusCodes.Status200OK)]
    public async Task<ActionResult<AuthResponse>> ResetPassword(
        [FromBody] ResetPasswordRequest request,
        CancellationToken ct)
    {
        var result = await authService.ResetPasswordAsync(request, ct);
        SetRefreshCookie(result.RefreshToken);
        return Ok(result);
    }

    [HttpPost("refresh")]
    [AllowAnonymous]
    [EnableRateLimiting("auth-strict")]
    [ProducesResponseType<AuthResponse>(StatusCodes.Status200OK)]
    public async Task<ActionResult<AuthResponse>> Refresh(
        [FromBody] RefreshTokenRequest? request,
        CancellationToken ct)
    {
        var token = !string.IsNullOrWhiteSpace(request?.RefreshToken)
            ? request.RefreshToken
            : Request.Cookies[RefreshCookieName];
        var result = await authService.RefreshSessionAsync(token ?? string.Empty, ct);
        SetRefreshCookie(result.RefreshToken);
        return Ok(result);
    }

    [HttpPost("logout")]
    [AllowAnonymous]
    public async Task<IActionResult> Logout(
        [FromBody] RefreshTokenRequest? request,
        CancellationToken ct)
    {
        var token = !string.IsNullOrWhiteSpace(request?.RefreshToken)
            ? request.RefreshToken
            : Request.Cookies[RefreshCookieName];
        await authService.LogoutAsync(token, ct);
        Response.Cookies.Delete(RefreshCookieName);
        return NoContent();
    }

    [HttpPost("resend-verification")]
    [Authorize]
    public async Task<ActionResult<VerificationCodeResponse>> ResendVerification(CancellationToken ct)
        => Ok(await authService.ResendVerificationAsync(ct));

    [HttpPost("verify-email")]
    [Authorize]
    public async Task<ActionResult<UserProfileDto>> VerifyEmail(
        [FromBody] VerifyEmailRequest request,
        CancellationToken ct)
        => Ok(await authService.VerifyEmailAsync(request, ct));

    private void SetRefreshCookie(string? refreshToken)
    {
        if (string.IsNullOrWhiteSpace(refreshToken)) return;
        Response.Cookies.Append(RefreshCookieName, refreshToken, new CookieOptions
        {
            HttpOnly = true,
            Secure = Request.IsHttps,
            SameSite = SameSiteMode.Lax,
            Expires = DateTimeOffset.UtcNow.AddDays(14),
            Path = "/api/auth"
        });
    }
}

