-- Datenbankschema Kleinteilelager für MariaDB
-- Erzeugt aus dem Datenmodell des Backends mit:
--   cd backend/Kleinteilelager.Api
--   dotnet run -- --schema      (mit Datenbank:Anbieter = MariaDb)
--
-- Normalerweise muss dieses Skript NICHT von Hand ausgeführt werden:
-- das Backend legt die Tabellen beim ersten Start selbst an.
-- Es dient zur Dokumentation und zum manuellen Anlegen.
--
-- Vorher einmalig als root:
--   CREATE DATABASE kleinteilelager CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
--   CREATE USER 'lager'@'localhost' IDENTIFIED BY 'passwort';
--   GRANT ALL PRIVILEGES ON kleinteilelager.* TO 'lager'@'localhost';

USE kleinteilelager;

CREATE TABLE `artikel` (
    `id` int NOT NULL AUTO_INCREMENT,
    `bezeichnung` varchar(100) CHARACTER SET utf8mb4 NOT NULL,
    `norm` varchar(30) CHARACTER SET utf8mb4 NOT NULL,
    CONSTRAINT `PK_artikel` PRIMARY KEY (`id`)
) CHARACTER SET=utf8mb4;

CREATE TABLE `lagerplatz` (
    `id` int NOT NULL AUTO_INCREMENT,
    `name` varchar(10) CHARACTER SET utf8mb4 NOT NULL,
    `reihe` int NOT NULL,
    `spalte` int NOT NULL,
    CONSTRAINT `PK_lagerplatz` PRIMARY KEY (`id`)
) CHARACTER SET=utf8mb4;

CREATE TABLE `bestand` (
    `lagerplatz_id` int NOT NULL,
    `artikel_id` int NOT NULL,
    `menge` int NOT NULL,
    `mindestbestand` int NOT NULL,
    CONSTRAINT `PK_bestand` PRIMARY KEY (`lagerplatz_id`),
    CONSTRAINT `ck_bestand_menge` CHECK (menge >= 0),
    CONSTRAINT `FK_bestand_artikel_artikel_id` FOREIGN KEY (`artikel_id`) REFERENCES `artikel` (`id`) ON DELETE RESTRICT,
    CONSTRAINT `FK_bestand_lagerplatz_lagerplatz_id` FOREIGN KEY (`lagerplatz_id`) REFERENCES `lagerplatz` (`id`) ON DELETE RESTRICT
) CHARACTER SET=utf8mb4;

CREATE TABLE `buchung` (
    `id` int NOT NULL AUTO_INCREMENT,
    `zeitpunkt` datetime(6) NOT NULL,
    `typ` varchar(20) CHARACTER SET utf8mb4 NOT NULL,
    `artikel_id` int NOT NULL,
    `lagerplatz_id` int NOT NULL,
    `menge` int NOT NULL,
    CONSTRAINT `PK_buchung` PRIMARY KEY (`id`),
    CONSTRAINT `FK_buchung_artikel_artikel_id` FOREIGN KEY (`artikel_id`) REFERENCES `artikel` (`id`) ON DELETE RESTRICT,
    CONSTRAINT `FK_buchung_lagerplatz_lagerplatz_id` FOREIGN KEY (`lagerplatz_id`) REFERENCES `lagerplatz` (`id`) ON DELETE RESTRICT
) CHARACTER SET=utf8mb4;

CREATE INDEX `IX_bestand_artikel_id` ON `bestand` (`artikel_id`);

CREATE INDEX `IX_buchung_artikel_id` ON `buchung` (`artikel_id`);

CREATE INDEX `IX_buchung_lagerplatz_id` ON `buchung` (`lagerplatz_id`);

CREATE INDEX `IX_buchung_zeitpunkt` ON `buchung` (`zeitpunkt`);

CREATE UNIQUE INDEX `IX_lagerplatz_name` ON `lagerplatz` (`name`);

CREATE UNIQUE INDEX `IX_lagerplatz_reihe_spalte` ON `lagerplatz` (`reihe`, `spalte`);

