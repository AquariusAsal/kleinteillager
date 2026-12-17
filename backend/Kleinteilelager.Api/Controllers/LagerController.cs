using Kleinteilelager.Api.Daten;
using Kleinteilelager.Api.Dienste;
using Kleinteilelager.Api.Dtos;
using Kleinteilelager.Api.Portal;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Kleinteilelager.Api.Controllers;

/// <summary>
/// REST-Schnittstelle für das Dashboard.
///
///   GET  /api/bestand            -> alle Lagerplätze mit Inhalt
///   GET  /api/buchungen?limit=50 -> letzte Buchungen, neueste zuerst
///   GET  /api/artikel            -> alle Artikel
///   POST /api/artikel            -> Body { bezeichnung, norm }, legt einen neuen Artikel an
///   GET  /api/portal             -> Zustand des Portals
///   POST /api/ausgabe            -> Body { artikelId, menge }
///   POST /api/einlagern          -> Body { artikelId, menge, lagerplatzId?, mindestbestand? }
/// </summary>
[ApiController]
[Route("api")]
public class LagerController(LagerService lager, LagerDbContext db, IPortalSteuerung portal, PortalSperre sperre) : ControllerBase
{
    [HttpGet("bestand")]
    public Task<List<BestandEintragDto>> Bestand(CancellationToken ct) => lager.BestandAsync(ct);

    [HttpGet("buchungen")]
    public Task<List<BuchungDto>> Buchungen([FromQuery] int limit = 50, CancellationToken ct = default) =>
        lager.BuchungenAsync(limit, ct);

    [HttpGet("artikel")]
    public async Task<List<ArtikelDto>> Artikel(CancellationToken ct) =>
        (await db.Artikel.AsNoTracking().OrderBy(a => a.Id).ToListAsync(ct)).Select(ArtikelDto.Von).ToList();

    [HttpPost("artikel")]
    public async Task<IActionResult> ArtikelAnlegen([FromBody] ArtikelAnlegenAnfrage anfrage, CancellationToken ct)
    {
        var (status, artikel, meldung) = await lager.ArtikelAnlegenAsync(anfrage, ct);
        return artikel is null ? StatusCode(status, new BuchungsAntwort(false, meldung)) : StatusCode(status, artikel);
    }

    [HttpGet("portal")]
    public PortalStatusDto Portal() => new(portal.Art, portal.Zustand.ToString(), portal.AktuelleBox, sperre.Schritt);

    // Bei Ausgabe und Einlagerung wird bewusst kein CancellationToken der Anfrage weitergegeben:
    // Schließt jemand den Browser, während das Portal fährt, soll die Fahrt trotzdem sauber
    // zu Ende laufen und gebucht werden.

    [HttpPost("ausgabe")]
    public async Task<IActionResult> Ausgabe([FromBody] AusgabeAnfrage anfrage)
    {
        var ergebnis = await lager.AusgabeAsync(anfrage, CancellationToken.None);
        return StatusCode(ergebnis.Status, ergebnis.Antwort);
    }

    [HttpPost("einlagern")]
    public async Task<IActionResult> Einlagern([FromBody] EinlagernAnfrage anfrage)
    {
        var ergebnis = await lager.EinlagernAsync(anfrage, CancellationToken.None);
        return StatusCode(ergebnis.Status, ergebnis.Antwort);
    }
}
