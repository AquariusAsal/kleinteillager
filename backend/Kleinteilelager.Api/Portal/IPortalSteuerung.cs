using Kleinteilelager.Api.Daten;

namespace Kleinteilelager.Api.Portal;

public enum PortalZustand
{
    Bereit,
    Faehrt,
    Stoerung,
}

/// <summary>
/// Schnittstelle zum Portal (Greifer, der die Boxen holt).
///
/// Welche Steuerung das Portal später bewegt, ist noch offen (Siemens S7-1200 oder ESP32).
/// Das Backend kennt nur diese Schnittstelle. Für die echte Hardware wird eine weitere
/// Klasse geschrieben (z. B. S7Portal über S7.Net/OPC UA oder Esp32Portal über HTTP/MQTT)
/// und in Program.cs statt SimuliertesPortal eingetragen. Der Rest bleibt gleich.
/// </summary>
public interface IPortalSteuerung
{
    /// <summary>Kurzname der Ausführung, z. B. "Simuliert" oder "S7-1200".</summary>
    string Art { get; }

    PortalZustand Zustand { get; }

    /// <summary>Box, die gerade an der Entnahmestelle steht oder bewegt wird.</summary>
    string? AktuelleBox { get; }

    /// <summary>Holt die Box aus dem Regal und stellt sie an der Entnahmestelle bereit.</summary>
    /// <exception cref="PortalFehler">wenn das Portal den Auftrag nicht ausführen kann</exception>
    Task BoxBereitstellenAsync(Lagerplatz platz, CancellationToken abbruch = default);

    /// <summary>Bringt die Box von der Entnahmestelle zurück an ihren Platz im Regal.</summary>
    /// <exception cref="PortalFehler">wenn das Portal den Auftrag nicht ausführen kann</exception>
    Task BoxZurueckstellenAsync(Lagerplatz platz, CancellationToken abbruch = default);
}

/// <summary>Das Portal meldet eine Störung (Endschalter, Zeitüberschreitung, keine Verbindung …).</summary>
public class PortalFehler(string meldung) : Exception(meldung);
