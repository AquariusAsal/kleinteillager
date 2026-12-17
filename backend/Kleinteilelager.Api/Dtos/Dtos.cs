using System.Text.Json.Serialization;
using Kleinteilelager.Api.Daten;

namespace Kleinteilelager.Api.Dtos;

// Datenformate der REST-Schnittstelle. Sie entsprechen 1:1 dashboard/src/types.ts
// (ASP.NET Core schreibt die Namen automatisch in camelCase, z. B. Lagerplatz -> lagerplatz).

public record ArtikelDto(int Id, string Bezeichnung, string Norm)
{
    public static ArtikelDto Von(Artikel a) => new(a.Id, a.Bezeichnung, a.Norm);
}

public record LagerplatzDto(int Id, string Name, int Reihe, int Spalte)
{
    public static LagerplatzDto Von(Lagerplatz l) => new(l.Id, l.Name, l.Reihe, l.Spalte);
}

/// <summary>Antwort von GET /api/bestand: ein Lagerplatz mit Inhalt. Kapazitaet = höchstens so viele Stück passen in die Box.</summary>
public record BestandEintragDto(LagerplatzDto Lagerplatz, ArtikelDto? Artikel, int Menge, int Mindestbestand, int Kapazitaet);

/// <summary>Body von POST /api/artikel: neuen Artikel anlegen.</summary>
public record ArtikelAnlegenAnfrage(string? Bezeichnung, string? Norm);

/// <summary>Antwort von GET /api/buchungen.</summary>
public record BuchungDto(int Id, DateTime Zeitpunkt, BuchungsTyp Typ, ArtikelDto Artikel, string LagerplatzName, int Menge)
{
    public static BuchungDto Von(Buchung b) =>
        new(b.Id, b.Zeitpunkt, b.Typ, ArtikelDto.Von(b.Artikel), b.Lagerplatz.Name, b.Menge);
}

/// <summary>Body von POST /api/ausgabe.</summary>
public record AusgabeAnfrage(int ArtikelId, int Menge);

/// <summary>
/// Body von POST /api/einlagern. Ohne lagerplatzId sucht das Backend selbst eine Box:
/// zuerst eine, die schon diesen Artikel enthält, sonst die erste freie.
/// </summary>
public record EinlagernAnfrage(int ArtikelId, int Menge, int? LagerplatzId = null, int? Mindestbestand = null);

/// <summary>Antwort von POST /api/ausgabe und POST /api/einlagern (auch bei Fehlern).</summary>
public record BuchungsAntwort(
    bool Ok,
    string Meldung,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] BuchungDto? Buchung = null);

/// <summary>Antwort von GET /api/portal. Schritt: "Holen", "Buchen", "Zurueckstellen" oder null (kein Auftrag).</summary>
public record PortalStatusDto(string Art, string Zustand, string? AktuelleBox, string? Schritt);
