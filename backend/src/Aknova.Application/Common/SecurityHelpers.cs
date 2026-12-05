using System.Security.Cryptography;
using System.Text;

namespace Aknova.Application.Common;

internal static class SecretHashHelper
{
    private const string Prefix = "$pbkdf2$";
    private const int SaltBytes = 16;
    private const int HashBytes = 32;
    private const int Iterations = 100_000;

    public static string HashSecret(string rawSecret)
    {
        var salt = RandomNumberGenerator.GetBytes(SaltBytes);
        var hash = Rfc2898DeriveBytes.Pbkdf2(
            Encoding.UTF8.GetBytes(rawSecret),
            salt,
            Iterations,
            HashAlgorithmName.SHA256,
            HashBytes);

        return $"{Prefix}{Convert.ToBase64String(salt)}${Convert.ToBase64String(hash)}";
    }

    public static bool VerifySecret(string? storedHashOrLegacy, string? providedSecret)
    {
        if (string.IsNullOrWhiteSpace(storedHashOrLegacy) || string.IsNullOrWhiteSpace(providedSecret))
        {
            return false;
        }

        var trimmedProvided = providedSecret.Trim();
        if (storedHashOrLegacy.StartsWith(Prefix, StringComparison.Ordinal))
        {
            var parts = storedHashOrLegacy[Prefix.Length..].Split('$', 2);
            if (parts.Length != 2) return false;
            try
            {
                var salt = Convert.FromBase64String(parts[0]);
                var expected = Convert.FromBase64String(parts[1]);
                var actual = Rfc2898DeriveBytes.Pbkdf2(
                    Encoding.UTF8.GetBytes(trimmedProvided),
                    salt,
                    Iterations,
                    HashAlgorithmName.SHA256,
                    expected.Length);
                return CryptographicOperations.FixedTimeEquals(actual, expected);
            }
            catch (FormatException)
            {
                return false;
            }
        }

        // Legacy plaintext fallback for rows created prior to hashing migration
        var legacyBytes = Encoding.UTF8.GetBytes(storedHashOrLegacy.Trim());
        var inputBytes = Encoding.UTF8.GetBytes(trimmedProvided);
        return legacyBytes.Length == inputBytes.Length &&
               CryptographicOperations.FixedTimeEquals(legacyBytes, inputBytes);
    }
}

internal static class UrlValidationHelper
{
    public static string? NormalizeAndValidateOptionalUrl(string? url)
    {
        if (string.IsNullOrWhiteSpace(url)) return null;
        var trimmed = url.Trim();

        // Allow safe raster data URIs (PNG/JPEG/WebP, never SVG) for direct logo uploads
        if (trimmed.StartsWith("data:image/png;base64,", StringComparison.OrdinalIgnoreCase) ||
            trimmed.StartsWith("data:image/jpeg;base64,", StringComparison.OrdinalIgnoreCase) ||
            trimmed.StartsWith("data:image/webp;base64,", StringComparison.OrdinalIgnoreCase))
        {
            if (trimmed.Length > 45_000)
                throw new Domain.Exceptions.DomainException("Uploaded logo image is too large. Please use a smaller image.");
            return trimmed;
        }

        // Allow safe root-relative asset paths (e.g. /assets/logo.png), reject protocol-relative //evil.com
        if (trimmed.StartsWith('/') && !trimmed.StartsWith("//", StringComparison.Ordinal))
        {
            return trimmed;
        }

        if (Uri.TryCreate(trimmed, UriKind.Absolute, out var uri) &&
            (uri.Scheme == Uri.UriSchemeHttps || uri.Scheme == Uri.UriSchemeHttp))
        {
            return trimmed;
        }

        throw new Domain.Exceptions.DomainException("Logo URL must be a valid http(s) URL, relative path, or uploaded PNG/JPEG/WebP image.");
    }
}

internal static class CsvHelper
{
    public static string Escape(string? value)
    {
        if (string.IsNullOrEmpty(value)) return string.Empty;

        // Neutralize spreadsheet formula injection (=, +, -, @, tab, CR)
        var sanitized = value;
        var first = sanitized[0];
        if (first is '=' or '+' or '-' or '@' or '\t' or '\r')
        {
            sanitized = "'" + sanitized;
        }

        if (sanitized.Contains(',') || sanitized.Contains('"') || sanitized.Contains('\n') || sanitized.Contains('\r'))
        {
            return $"\"{sanitized.Replace("\"", "\"\"")}\"";
        }

        return sanitized;
    }
}

internal static class PhoneMaskHelper
{
    public static string? Mask(string? phone)
    {
        if (string.IsNullOrWhiteSpace(phone)) return null;
        var trimmed = phone.Trim();
        if (trimmed.Length <= 4) return new string('*', trimmed.Length);
        return new string('*', trimmed.Length - 4) + trimmed[^4..];
    }
}
