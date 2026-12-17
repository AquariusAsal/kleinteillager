using Kleinteilelager.Api.Daten;

namespace Kleinteilelager.Api.Portal;

public class PortalOptionen
{
    /// <summary>"Simuliert" – weitere Arten kommen dazu, sobald die Steuerung feststeht.</summary>
    public string Art { get; set; } = "Simuliert";

    /// <summary>Simulierte Dauer einer Fahrt (Regal → Entnahme oder zurück) in Millisekunden.</summary>
    public int FahrzeitMs { get; set; } = 750;
}

/// <summary>
/// Portal ohne Hardware: wartet nur die Fahrzeit ab und schreibt ins Log.
/// So lassen sich Backend und Dashboard testen, bevor die Mechanik fertig ist.
/// </summary>
public class SimuliertesPortal(PortalOptionen optionen, ILogger<SimuliertesPortal> log) : IPortalSteuerung
{
    public string Art => "Simuliert";
    public PortalZustand Zustand { get; private set; } = PortalZustand.Bereit;
    public string? AktuelleBox { get; private set; }

    public Task BoxBereitstellenAsync(Lagerplatz platz, CancellationToken abbruch = default) =>
        FahreAsync(platz, $"Hole Box {platz.Name} (Reihe {platz.Reihe}, Spalte {platz.Spalte}) zur Entnahme", abbruch);

    public async Task BoxZurueckstellenAsync(Lagerplatz platz, CancellationToken abbruch = default)
    {
        await FahreAsync(platz, $"Stelle Box {platz.Name} zurück ins Regal", abbruch);
        AktuelleBox = null; // Entnahmestelle ist wieder leer
    }

    private async Task FahreAsync(Lagerplatz platz, string beschreibung, CancellationToken abbruch)
    {
        if (Zustand == PortalZustand.Faehrt)
            throw new PortalFehler("Portal fährt bereits."); // darf durch die Sperre im LagerService nie passieren

        Zustand = PortalZustand.Faehrt;
        AktuelleBox = platz.Name;
        log.LogInformation("[Portal simuliert] {Beschreibung} …", beschreibung);
        try
        {
            await Task.Delay(optionen.FahrzeitMs, abbruch);
            Zustand = PortalZustand.Bereit;
            log.LogInformation("[Portal simuliert] fertig.");
        }
        catch (OperationCanceledException)
        {
            Zustand = PortalZustand.Stoerung;
            throw new PortalFehler("Fahrt abgebrochen.");
        }
    }
}
