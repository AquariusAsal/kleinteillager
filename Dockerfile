# Ein Container mit Backend + fertigem Dashboard (z. B. für Railway oder Fly.io).
# Bauen und lokal testen:  docker build -t kleinteilelager .  &&  docker run -p 5080:10000 kleinteilelager

# 1) Dashboard bauen
FROM node:22-alpine AS dashboard
WORKDIR /src/dashboard
COPY dashboard/package.json dashboard/package-lock.json ./
RUN npm ci
COPY dashboard/ ./
RUN npm run build

# 2) Backend veröffentlichen
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS backend
WORKDIR /src
COPY backend/Kleinteilelager.Api/Kleinteilelager.Api.csproj backend/Kleinteilelager.Api/
RUN dotnet restore backend/Kleinteilelager.Api/Kleinteilelager.Api.csproj
COPY backend/ backend/
RUN dotnet publish backend/Kleinteilelager.Api/Kleinteilelager.Api.csproj -c Release -o /app --no-restore

# 3) Laufzeit-Image
FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=backend /app ./
COPY --from=dashboard /src/dashboard/dist ./wwwroot-dashboard

# Einstellungen über Umgebungsvariablen (überschreiben appsettings.json).
# Geheimnisse (Passwort, Datenbank-Zugang) NICHT hier eintragen, sondern beim Hoster setzen.
ENV PORT=10000 \
    Dashboard__Ordner=/app/wwwroot-dashboard \
    Datenbank__Anbieter=Sqlite \
    Datenbank__Verbindung="Data Source=/data/kleinteilelager.db" \
    Zugriff__SchluesselOrdner=/data/schluessel
RUN mkdir -p /data
EXPOSE 10000
ENTRYPOINT ["dotnet", "Kleinteilelager.Api.dll"]
