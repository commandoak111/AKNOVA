using Aknova.Domain.Exceptions;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Aknova.API.Middleware;

public sealed class GlobalExceptionMiddleware(
    RequestDelegate next,
    ILogger<GlobalExceptionMiddleware> logger)
{
    public async Task InvokeAsync(HttpContext context)
    {
        try
        {
            await next(context);
        }
        catch (DomainException ex)
        {
            logger.LogWarning(ex, "Domain exception on {Method} {Path}", context.Request.Method, context.Request.Path);
            await WriteProblemAsync(context, ex.StatusCode, ex.Message);
        }
        catch (DbUpdateConcurrencyException ex)
        {
            logger.LogWarning(ex, "Concurrency conflict on {Method} {Path}", context.Request.Method, context.Request.Path);
            await WriteProblemAsync(context, StatusCodes.Status409Conflict, "This record was modified by another request. Please refresh and retry.");
        }
        catch (DbUpdateException ex)
        {
            logger.LogWarning(ex, "Database update error on {Method} {Path}", context.Request.Method, context.Request.Path);
            var (statusCode, detail) = ClassifyDbUpdateException(ex);
            await WriteProblemAsync(context, statusCode, detail);
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Unhandled exception on {Method} {Path}", context.Request.Method, context.Request.Path);
            await WriteProblemAsync(context, StatusCodes.Status500InternalServerError, "An unexpected server error occurred.");
        }
    }

    private static (int StatusCode, string Detail) ClassifyDbUpdateException(DbUpdateException ex)
    {
        var sqlState = ex.InnerException?.GetType().GetProperty("SqlState")?.GetValue(ex.InnerException) as string;
        return sqlState switch
        {
            "22001" => (StatusCodes.Status400BadRequest, "One or more fields exceed the maximum allowed length."),
            "23502" => (StatusCodes.Status400BadRequest, "A required field is missing."),
            "23503" => (StatusCodes.Status409Conflict, "Operation failed because the referenced record does not exist or is in use."),
            _ => (StatusCodes.Status409Conflict, "Operation conflicted with an existing record or constraint. Please review and try again.")
        };
    }

    private static Task WriteProblemAsync(HttpContext context, int statusCode, string detail)
    {
        if (context.Response.HasStarted)
        {
            return Task.CompletedTask;
        }

        context.Response.StatusCode = statusCode;
        context.Response.ContentType = "application/problem+json";
        var problem = new ProblemDetails
        {
            Status = statusCode,
            Title = statusCode switch
            {
                400 => "Bad Request",
                401 => "Unauthorized",
                403 => "Forbidden",
                404 => "Not Found",
                409 => "Conflict",
                _ => "Server Error"
            },
            Detail = detail,
            Instance = context.Request.Path
        };
        problem.Extensions["traceId"] = context.TraceIdentifier;
        return context.Response.WriteAsJsonAsync(problem);
    }
}
