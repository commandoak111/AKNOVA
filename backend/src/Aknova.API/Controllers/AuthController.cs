using Aknova.Application.DTOs;
using Aknova.Application.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Aknova.API.Controllers;

[ApiController]
[Route("api/auth")]
public sealed class AuthController(IAuthService authService) : ControllerBase
{
    [HttpPost("register-business")]
    [AllowAnonymous]
    [ProducesResponseType<AuthResponse>(StatusCodes.Status201Created)]
    public async Task<ActionResult<AuthResponse>> RegisterBusiness(
        [FromBody] RegisterBusinessRequest request,
        CancellationToken ct)
    {
        var result = await authService.RegisterBusinessAsync(request, ct);
        return CreatedAtAction(nameof(Me), result);
    }

    [HttpPost("login")]
    [AllowAnonymous]
    [ProducesResponseType<AuthResponse>(StatusCodes.Status200OK)]
    public async Task<ActionResult<AuthResponse>> Login(
        [FromBody] LoginRequest request,
        CancellationToken ct)
    {
        var result = await authService.LoginAsync(request, ct);
        return Ok(result);
    }

    [HttpPost("demo-login")]
    [AllowAnonymous]
    [ProducesResponseType<AuthResponse>(StatusCodes.Status200OK)]
    public async Task<ActionResult<AuthResponse>> DemoLogin(CancellationToken ct)
        => Ok(await authService.DemoLoginAsync(ct));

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
        => Ok(await authService.ChangeOwnPasswordAsync(request, ct));

    [HttpPost("set-pin")]
    [Authorize]
    public async Task<IActionResult> SetCounterPin([FromBody] SetCounterPinRequest request, CancellationToken ct)
    {
        await authService.SetOwnCounterPinAsync(request, ct);
        return NoContent();
    }

    [HttpPost("quick-switch")]
    [Authorize]
    [ProducesResponseType<AuthResponse>(StatusCodes.Status200OK)]
    public async Task<ActionResult<AuthResponse>> QuickSwitchCounter(
        [FromBody] QuickSwitchCounterRequest request,
        CancellationToken ct)
        => Ok(await authService.QuickSwitchCounterAsync(request, ct));
}

