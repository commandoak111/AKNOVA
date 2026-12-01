namespace Aknova.Application.Services;

public static class TimeZoneHelper
{
    public static TimeZoneInfo Resolve(string? timeZoneId)
    {
        if (!string.IsNullOrWhiteSpace(timeZoneId))
        {
            try
            {
                return TimeZoneInfo.FindSystemTimeZoneById(timeZoneId);
            }
            catch (TimeZoneNotFoundException)
            {
                if (timeZoneId.Equals("Asia/Kolkata", StringComparison.OrdinalIgnoreCase))
                {
                    try { return TimeZoneInfo.FindSystemTimeZoneById("India Standard Time"); }
                    catch { /* fallback below */ }
                }
            }
        }
        return TimeZoneInfo.Utc;
    }

    public static (DateTime StartUtc, DateTime EndUtc) GetLocalDayRangeUtc(DateOnly date, TimeZoneInfo tz)
    {
        var startLocal = date.ToDateTime(TimeOnly.MinValue, DateTimeKind.Unspecified);
        var endLocal = startLocal.AddDays(1);
        return (TimeZoneInfo.ConvertTimeToUtc(startLocal, tz), TimeZoneInfo.ConvertTimeToUtc(endLocal, tz));
    }

    public static (DateTime StartUtc, DateTime EndUtc) GetLocalMonthRangeUtc(int year, int month, TimeZoneInfo tz)
    {
        var startLocal = new DateTime(year, month, 1, 0, 0, 0, DateTimeKind.Unspecified);
        var endLocal = startLocal.AddMonths(1);
        return (TimeZoneInfo.ConvertTimeToUtc(startLocal, tz), TimeZoneInfo.ConvertTimeToUtc(endLocal, tz));
    }

    public static DateOnly GetLocalToday(TimeZoneInfo tz)
    {
        var localNow = TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, tz);
        return DateOnly.FromDateTime(localNow);
    }
}

