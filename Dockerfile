FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

COPY NuGet.Config ./
COPY backend/src/Aknova.Domain/Aknova.Domain.csproj backend/src/Aknova.Domain/
COPY backend/src/Aknova.Application/Aknova.Application.csproj backend/src/Aknova.Application/
COPY backend/src/Aknova.Infrastructure/Aknova.Infrastructure.csproj backend/src/Aknova.Infrastructure/
COPY backend/src/Aknova.API/Aknova.API.csproj backend/src/Aknova.API/
RUN dotnet restore backend/src/Aknova.API/Aknova.API.csproj

COPY backend/src/ backend/src/
RUN dotnet publish backend/src/Aknova.API/Aknova.API.csproj -c Release -o /app/publish --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
COPY --from=build /app/publish .
ENV ASPNETCORE_ENVIRONMENT=Production
EXPOSE 8080
ENTRYPOINT ["sh", "-c", "dotnet Aknova.API.dll --urls http://0.0.0.0:${PORT:-8080}"]

