namespace Aknova.Domain.Exceptions;

public class DomainException : Exception
{
    public int StatusCode { get; }

    public DomainException(string message, int statusCode = 400) : base(message)
    {
        StatusCode = statusCode;
    }
}

public sealed class NotFoundException(string message) : DomainException(message, 404);
public sealed class ConflictException(string message) : DomainException(message, 409);
public sealed class ForbiddenAppException(string message) : DomainException(message, 403);
public sealed class UnauthorizedAppException(string message) : DomainException(message, 401);

