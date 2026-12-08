#!/usr/bin/env python3
"""
Auswertung der CSV-Exporte aus der Ausgaben-App am PC.

Verwendung:
    pip install -r tools/analyse/requirements.txt
    python tools/analyse/analyse.py ausgaben_2026-12-07.csv
    python tools/analyse/analyse.py ausgaben.csv --jahr 2026 --excel bericht.xlsx --sqlite ausgaben.db --plots

Was das Skript macht:
  * liest beide CSV-Varianten der App (Standard: "," + Punkt, Excel-DE: ";" + Komma) inkl. UTF-8-BOM
  * berechnet Monats-, Kategorie-, Händler-, Währungs- und Kontoübersichten in EUR
  * Umbuchungen / Sparen / Bargeldabhebungen können mit --ohne ausgeschlossen werden
  * optional: Excel-Bericht (mehrere Blätter), SQLite-Datenbank für eigene SQL-Abfragen, PNG-Diagramme

Spalten der CSV (siehe README):
  id, date, type (expense|income), merchant, description, category, original_amount, original_currency,
  fx_rate_to_eur, fx_date, fx_source, eur_amount, payment_method, source, account, tags, notes, merchant_group (optional)
"""
from __future__ import annotations

import argparse
import sqlite3
import sys
from pathlib import Path

try:
    import pandas as pd
except ImportError:  # pragma: no cover
    sys.exit("pandas fehlt – bitte zuerst:  pip install -r tools/analyse/requirements.txt")

# Kategorien, die standardmäßig NICHT als Ausgabe/Einnahme zählen (wie in der App voreingestellt)
DEFAULT_EXCLUDED = ["Bargeldabhebung", "Sparen & Investieren", "Umbuchung (eigenes Konto)"]


def load(path: Path) -> pd.DataFrame:
    """Liest den Export – erkennt Trennzeichen und Dezimalformat automatisch."""
    with open(path, encoding="utf-8-sig") as fh:
        header = fh.readline()
    sep = ";" if header.count(";") > header.count(",") else ","
    decimal = "," if sep == ";" else "."
    df = pd.read_csv(path, sep=sep, decimal=decimal, encoding="utf-8-sig", dtype={"id": str, "tags": str, "notes": str})
    required = {"date", "type", "category", "eur_amount"}
    missing = required - set(df.columns)
    if missing:
        sys.exit(f"Die Datei sieht nicht wie ein Export der App aus (fehlende Spalten: {', '.join(sorted(missing))}).")
    df["date"] = pd.to_datetime(df["date"], format="%Y-%m-%d")
    df["month"] = df["date"].dt.to_period("M").astype(str)
    df["year"] = df["date"].dt.year
    for col in ("merchant", "description", "account", "tags", "notes", "payment_method", "merchant_group"):
        if col in df:
            df[col] = df[col].fillna("")
    # Zusammengefasster Händlername (ab App-Version mit „Händler zusammenfassen“), sonst Rohname
    if "merchant_group" not in df:
        df["merchant_group"] = df["merchant"]
    df["merchant_group"] = df["merchant_group"].where(df["merchant_group"] != "", df["merchant"])
    # Vorzeichenbehafteter Betrag: Ausgaben negativ, Einnahmen positiv
    df["signed_eur"] = df["eur_amount"].where(df["type"] == "income", -df["eur_amount"])
    return df


def eur(x: float) -> str:
    return f"{x:,.2f} €".replace(",", "X").replace(".", ",").replace("X", ".")


def print_table(title: str, frame: pd.DataFrame) -> None:
    print(f"\n=== {title} ===")
    if frame.empty:
        print("(keine Daten)")
        return
    fmt = frame.copy()
    for c in fmt.columns:
        if not pd.api.types.is_float_dtype(fmt[c]):
            continue
        name = str(c)
        if "%" in name:
            fmt[c] = fmt[c].map(lambda v: "" if pd.isna(v) else f"{v:.1f} %".replace(".", ","))
        elif name.startswith("Kurs"):
            fmt[c] = fmt[c].map(lambda v: f"{v:.6f}".replace(".", ","))
        elif name == "Original":
            fmt[c] = fmt[c].map(lambda v: f"{v:,.2f}".replace(",", "X").replace(".", ",").replace("X", "."))
        else:
            fmt[c] = fmt[c].map(eur)
    print(fmt.to_string())


def analyse(df: pd.DataFrame, top: int) -> dict[str, pd.DataFrame]:
    exp = df[df["type"] == "expense"]
    inc = df[df["type"] == "income"]
    out: dict[str, pd.DataFrame] = {}

    monthly = (
        df.pivot_table(index="month", columns="type", values="eur_amount", aggfunc="sum", fill_value=0.0)
        .reindex(columns=["expense", "income"], fill_value=0.0)
        .rename(columns={"expense": "Ausgaben", "income": "Einnahmen"})
    )
    monthly["Saldo"] = monthly["Einnahmen"] - monthly["Ausgaben"]
    monthly["Sparquote %"] = (monthly["Saldo"] / monthly["Einnahmen"].where(monthly["Einnahmen"] > 0) * 100).round(1)
    out["Monate"] = monthly

    cat = exp.groupby("category")["eur_amount"].agg(Summe="sum", Anzahl="count", Durchschnitt="mean").sort_values("Summe", ascending=False)
    total = cat["Summe"].sum()
    cat["Anteil %"] = (cat["Summe"] / total * 100).round(1) if total else 0.0
    out["Kategorien"] = cat

    out["Kategorie x Monat"] = exp.pivot_table(index="category", columns="month", values="eur_amount", aggfunc="sum", fill_value=0.0)

    out["Top-Händler"] = (
        exp.groupby("merchant_group")["eur_amount"].agg(Summe="sum", Anzahl="count").sort_values("Summe", ascending=False).head(top)
    )
    out["Einnahmen"] = inc.groupby("category")["eur_amount"].agg(Summe="sum", Anzahl="count").sort_values("Summe", ascending=False)
    out["Währungen"] = (
        df[df["original_currency"] != "EUR"]
        .groupby("original_currency")
        .agg(Original=("original_amount", "sum"), EUR=("eur_amount", "sum"), Anzahl=("id", "count"), Kurs_min=("fx_rate_to_eur", "min"), Kurs_max=("fx_rate_to_eur", "max"))
    )
    out["Konten & Quellen"] = df.pivot_table(index=["source", "account"], columns="type", values="eur_amount", aggfunc="sum", fill_value=0.0)
    out["Zahlungsarten"] = exp.groupby("payment_method")["eur_amount"].agg(Summe="sum", Anzahl="count").sort_values("Summe", ascending=False)
    return out


def write_excel(path: Path, df: pd.DataFrame, tables: dict[str, pd.DataFrame]) -> None:
    try:
        with pd.ExcelWriter(path) as xl:
            for name, t in tables.items():
                t.to_excel(xl, sheet_name=name[:31])
            df.drop(columns=["month", "year"]).to_excel(xl, sheet_name="Buchungen", index=False)
    except ModuleNotFoundError:
        sys.exit("Für den Excel-Export bitte openpyxl installieren:  pip install openpyxl")
    print(f"\nExcel-Bericht: {path}")


def write_sqlite(path: Path, df: pd.DataFrame) -> None:
    with sqlite3.connect(path) as con:
        out = df.drop(columns=["month"]).copy()
        out["date"] = out["date"].dt.strftime("%Y-%m-%d")
        out.to_sql("transactions", con, if_exists="replace", index=False)
        con.execute("CREATE INDEX IF NOT EXISTS ix_date ON transactions(date)")
        con.execute("CREATE INDEX IF NOT EXISTS ix_cat ON transactions(category)")
    print(f"\nSQLite-Datenbank: {path}  (Tabelle 'transactions')")
    print("  Beispiel:  sqlite3 " + str(path) + " \"SELECT category, ROUND(SUM(eur_amount),2) FROM transactions WHERE type='expense' GROUP BY 1 ORDER BY 2 DESC;\"")


def write_plots(folder: Path, tables: dict[str, pd.DataFrame]) -> None:
    try:
        import matplotlib

        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
    except ImportError:
        sys.exit("Für Diagramme bitte matplotlib installieren:  pip install matplotlib")
    folder.mkdir(parents=True, exist_ok=True)

    m = tables["Monate"][["Ausgaben", "Einnahmen"]]
    ax = m.plot(kind="bar", figsize=(10, 4.5), color=["#1a56db", "#08875a"], width=0.75)
    ax.set_title("Ausgaben und Einnahmen pro Monat (EUR)")
    ax.set_xlabel("")
    ax.grid(axis="y", alpha=0.3)
    plt.tight_layout()
    plt.savefig(folder / "monate.png", dpi=150)
    plt.close()

    c = tables["Kategorien"]["Summe"].head(12)[::-1]
    ax = c.plot(kind="barh", figsize=(8, 5), color="#1a56db")
    ax.set_title("Ausgaben nach Kategorie (EUR)")
    ax.set_ylabel("")
    ax.grid(axis="x", alpha=0.3)
    plt.tight_layout()
    plt.savefig(folder / "kategorien.png", dpi=150)
    plt.close()
    print(f"\nDiagramme: {folder / 'monate.png'}, {folder / 'kategorien.png'}")


def main() -> None:
    p = argparse.ArgumentParser(description="Auswertung des CSV-Exports der Ausgaben-App")
    p.add_argument("csv", type=Path, help="exportierte CSV-Datei")
    p.add_argument("--jahr", type=int, help="nur dieses Jahr auswerten")
    p.add_argument("--von", help="ab Datum (JJJJ-MM-TT)")
    p.add_argument("--bis", help="bis Datum (JJJJ-MM-TT)")
    p.add_argument("--konto", help="nur dieses Konto (z. B. 'BBVA')")
    p.add_argument("--ohne", nargs="*", default=DEFAULT_EXCLUDED, metavar="KATEGORIE",
                   help="Kategorien, die nicht zählen (Standard: Bargeldabhebung, Sparen, Umbuchung). '--ohne' ohne Werte = alles zählen")
    p.add_argument("--top", type=int, default=15, help="Anzahl Top-Händler (Standard 15)")
    p.add_argument("--excel", type=Path, help="Bericht als .xlsx speichern (benötigt openpyxl)")
    p.add_argument("--sqlite", type=Path, help="Daten in eine SQLite-Datei schreiben")
    p.add_argument("--plots", nargs="?", const=Path("tools/analyse/out"), type=Path, help="PNG-Diagramme speichern (Ordner)")
    a = p.parse_args()

    if not a.csv.exists():
        sys.exit(f"Datei nicht gefunden: {a.csv}")
    df = load(a.csv)
    if a.jahr:
        df = df[df["year"] == a.jahr]
    if a.von:
        df = df[df["date"] >= pd.Timestamp(a.von)]
    if a.bis:
        df = df[df["date"] <= pd.Timestamp(a.bis)]
    if a.konto:
        df = df[df["account"].str.lower() == a.konto.lower()]
    excluded = df[df["category"].isin(a.ohne)]
    df = df[~df["category"].isin(a.ohne)]

    if df.empty:
        sys.exit("Keine Buchungen im gewählten Zeitraum.")

    exp = df.loc[df["type"] == "expense", "eur_amount"].sum()
    inc = df.loc[df["type"] == "income", "eur_amount"].sum()
    print(f"Datei:      {a.csv}")
    print(f"Zeitraum:   {df['date'].min():%d.%m.%Y} – {df['date'].max():%d.%m.%Y}  ({len(df)} Buchungen)")
    print(f"Ausgaben:   {eur(exp)}")
    print(f"Einnahmen:  {eur(inc)}")
    print(f"Saldo:      {eur(inc - exp)}")
    months = df["month"].nunique()
    if months:
        print(f"Ø Ausgaben/Monat: {eur(exp / months)}  über {months} Monate")
    if len(excluded):
        print(f"Nicht gezählt ({', '.join(a.ohne)}): {len(excluded)} Buchungen, {eur(excluded['eur_amount'].sum())}")

    tables = analyse(df, a.top)
    for name in ("Monate", "Kategorien", "Top-Händler", "Einnahmen", "Währungen", "Konten & Quellen", "Zahlungsarten"):
        print_table(name, tables[name])

    if a.excel:
        write_excel(a.excel, df, tables)
    if a.sqlite:
        write_sqlite(a.sqlite, df)
    if a.plots:
        write_plots(a.plots, tables)


if __name__ == "__main__":
    pd.set_option("display.width", 160)
    pd.set_option("display.max_columns", 30)
    main()
