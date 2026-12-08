import { useState } from 'preact/hooks';
import { db } from '../db/db';
import { backupReminder, runBackup } from '../export/export';
import { useApp } from './context';
import { useLive } from './hooks';
import { Icon } from './icons';
import { toast, toastError } from './toast';

const SNOOZE_DAYS = 7;

/** Hinweis auf der Übersicht, wenn das letzte Backup älter als 30 Tage ist (oder es noch keins gibt). */
export function BackupReminder() {
  const { txs } = useApp();
  const last = useLive(async () => (await db.meta.get('lastBackupAt'))?.value as number | undefined, [], undefined);
  const snooze = useLive(async () => (await db.meta.get('backupSnoozeUntil'))?.value as number | undefined, [], undefined);
  const [busy, setBusy] = useState(false);
  const r = backupReminder(last, snooze, txs.length);
  if (!r.show) return null;

  const backup = async () => {
    setBusy(true);
    try {
      const res = await runBackup('share');
      if (res === 'shared') toast('Backup geteilt – gut gemacht!');
      if (res === 'downloaded') toast('Backup im Download-Ordner gespeichert');
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };
  const later = () => db.meta.put({ key: 'backupSnoozeUntil', value: Date.now() + SNOOZE_DAYS * 86_400_000 });

  return (
    <section class="notice warn" style={{ marginTop: 14, alignItems: 'flex-start' }}>
      <Icon name="database" size={22} />
      <div class="grow">
        <div class="bold">Zeit für ein Backup</div>
        <div class="small muted">
          {r.days === null
            ? `Du hast noch kein Backup. Deine ${txs.length} Buchungen liegen nur auf diesem Handy.`
            : `Dein letztes Backup ist ${r.days} Tage alt.`}{' '}
          Am besten in Google Drive speichern.
        </div>
        <div class="row" style={{ marginTop: 10, gap: 8 }}>
          <button class="btn sm" disabled={busy} onClick={backup}>
            <Icon name="share" size={16} /> Jetzt sichern
          </button>
          <button class="btn sm ghost" onClick={later}>
            Später
          </button>
        </div>
      </div>
    </section>
  );
}
