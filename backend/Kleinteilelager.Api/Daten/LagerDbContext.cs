using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace Kleinteilelager.Api.Daten;

/// <summary>
/// Verbindung zur Datenbank. Funktioniert mit SQLite (Entwicklung) und MariaDB (Betrieb).
/// Das Schema entspricht datenbank/schema_mariadb.sql.
/// </summary>
public class LagerDbContext(DbContextOptions<LagerDbContext> optionen) : DbContext(optionen)
{
    public DbSet<Artikel> Artikel => Set<Artikel>();
    public DbSet<Lagerplatz> Lagerplaetze => Set<Lagerplatz>();
    public DbSet<Bestand> Bestaende => Set<Bestand>();
    public DbSet<Buchung> Buchungen => Set<Buchung>();

    protected override void OnModelCreating(ModelBuilder mb)
    {
        mb.Entity<Artikel>(e =>
        {
            e.ToTable("artikel");
            e.HasKey(a => a.Id);
            e.Property(a => a.Id).HasColumnName("id");
            e.Property(a => a.Bezeichnung).HasColumnName("bezeichnung").HasMaxLength(100).IsRequired();
            e.Property(a => a.Norm).HasColumnName("norm").HasMaxLength(30).IsRequired();
        });

        mb.Entity<Lagerplatz>(e =>
        {
            e.ToTable("lagerplatz");
            e.HasKey(l => l.Id);
            e.Property(l => l.Id).HasColumnName("id");
            e.Property(l => l.Name).HasColumnName("name").HasMaxLength(10).IsRequired();
            e.Property(l => l.Reihe).HasColumnName("reihe");
            e.Property(l => l.Spalte).HasColumnName("spalte");
            e.HasIndex(l => l.Name).IsUnique();
            e.HasIndex(l => new { l.Reihe, l.Spalte }).IsUnique();
        });

        mb.Entity<Bestand>(e =>
        {
            e.ToTable("bestand");
            e.HasKey(b => b.LagerplatzId);
            e.Property(b => b.LagerplatzId).HasColumnName("lagerplatz_id").ValueGeneratedNever();
            e.Property(b => b.ArtikelId).HasColumnName("artikel_id");
            e.Property(b => b.Menge).HasColumnName("menge");
            e.Property(b => b.Mindestbestand).HasColumnName("mindestbestand");
            e.HasOne(b => b.Lagerplatz).WithOne(l => l.Bestand)
                .HasForeignKey<Bestand>(b => b.LagerplatzId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(b => b.Artikel).WithMany()
                .HasForeignKey(b => b.ArtikelId).OnDelete(DeleteBehavior.Restrict);
            e.ToTable(t => t.HasCheckConstraint("ck_bestand_menge", "menge >= 0"));
        });

        // SQLite merkt sich nicht, dass eine Zeit UTC ist. Beim Lesen wird das wieder gesetzt,
        // damit im JSON "...Z" steht und der Browser die Uhrzeit richtig umrechnet.
        var alsUtc = new ValueConverter<DateTime, DateTime>(
            v => v.ToUniversalTime(),
            v => DateTime.SpecifyKind(v, DateTimeKind.Utc));

        mb.Entity<Buchung>(e =>
        {
            e.ToTable("buchung");
            e.HasKey(b => b.Id);
            e.Property(b => b.Id).HasColumnName("id");
            e.Property(b => b.Zeitpunkt).HasColumnName("zeitpunkt").HasConversion(alsUtc);
            e.Property(b => b.Typ).HasColumnName("typ").HasConversion<string>().HasMaxLength(20);
            e.Property(b => b.ArtikelId).HasColumnName("artikel_id");
            e.Property(b => b.LagerplatzId).HasColumnName("lagerplatz_id");
            e.Property(b => b.Menge).HasColumnName("menge");
            e.HasOne(b => b.Artikel).WithMany()
                .HasForeignKey(b => b.ArtikelId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(b => b.Lagerplatz).WithMany()
                .HasForeignKey(b => b.LagerplatzId).OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(b => b.Zeitpunkt);
        });
    }
}
