const express = require('express');
const path = require('path');
const fs = require('fs');
const sqlite3 = require('sqlite3').verbose();

const app = express();
const PORT = process.env.PORT || 3000;
const DB_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DB_DIR, 'tasks.db');

if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}

const db = new sqlite3.Database(DB_FILE, (err) => {
  if (err) {
    console.error('Fehler beim Öffnen der Datenbank:', err.message);
    process.exit(1);
  }
  console.log('SQLite-Datenbank verbunden:', DB_FILE);
});

const initSql = `
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL,
  subject TEXT NOT NULL,
  topic TEXT NOT NULL,
  description TEXT NOT NULL,
  due_date TEXT NOT NULL,
  created_at TEXT NOT NULL
);
`;

db.exec(initSql, (err) => {
  if (err) {
    console.error('Fehler beim Initialisieren der Datenbank:', err.message);
    process.exit(1);
  }
});

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/tasks', (req, res) => {
  const username = req.query.username;
  if (!username) {
    return res.status(400).json({ error: 'username ist erforderlich' });
  }
  const sql = `SELECT id, username, subject, topic, description, due_date AS dueDate, created_at AS createdAt
               FROM tasks
               WHERE username = ?
               ORDER BY due_date ASC, created_at ASC`;
  db.all(sql, [username.trim()], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: 'Datenbankfehler' });
    }
    res.json(rows);
  });
});

app.post('/api/tasks', (req, res) => {
  const { username, subject, topic, description, dueDate } = req.body;
  if (!username || !subject || !topic || !description || !dueDate) {
    return res.status(400).json({ error: 'Alle Felder sind erforderlich' });
  }

  const createdAt = new Date().toISOString();
  const sql = `INSERT INTO tasks (username, subject, topic, description, due_date, created_at)
               VALUES (?, ?, ?, ?, ?, ?)`;
  db.run(sql, [username.trim(), subject.trim(), topic.trim(), description.trim(), dueDate, createdAt], function (err) {
    if (err) {
      return res.status(500).json({ error: 'Datenbankfehler' });
    }
    res.json({ id: this.lastID, username, subject, topic, description, dueDate, createdAt });
  });
});

app.put('/api/tasks/:id', (req, res) => {
  const id = Number(req.params.id);
  const { username, subject, topic, description, dueDate } = req.body;
  if (!id || !username || !subject || !topic || !description || !dueDate) {
    return res.status(400).json({ error: 'Alle Felder sind erforderlich' });
  }

  const sql = `UPDATE tasks SET subject = ?, topic = ?, description = ?, due_date = ?
               WHERE id = ? AND username = ?`;
  db.run(sql, [subject.trim(), topic.trim(), description.trim(), dueDate, id, username.trim()], function (err) {
    if (err) {
      return res.status(500).json({ error: 'Datenbankfehler' });
    }
    if (this.changes === 0) {
      return res.status(404).json({ error: 'Aufgabe nicht gefunden oder Zugriff verweigert' });
    }
    res.json({ id, username, subject, topic, description, dueDate });
  });
});

app.delete('/api/tasks/:id', (req, res) => {
  const id = Number(req.params.id);
  const username = req.query.username;
  if (!id || !username) {
    return res.status(400).json({ error: 'ID und username sind erforderlich' });
  }

  const sql = `DELETE FROM tasks WHERE id = ? AND username = ?`;
  db.run(sql, [id, username.trim()], function (err) {
    if (err) {
      return res.status(500).json({ error: 'Datenbankfehler' });
    }
    if (this.changes === 0) {
      return res.status(404).json({ error: 'Aufgabe nicht gefunden oder Zugriff verweigert' });
    }
    res.json({ success: true });
  });
});

app.get('/api/tasks/:id/ics', (req, res) => {
  const id = Number(req.params.id);
  const username = req.query.username;
  if (!id || !username) {
    return res.status(400).json({ error: 'ID und username sind erforderlich' });
  }

  const sql = `SELECT id, subject, topic, description, due_date AS dueDate FROM tasks WHERE id = ? AND username = ?`;
  db.get(sql, [id, username.trim()], (err, task) => {
    if (err) {
      return res.status(500).json({ error: 'Datenbankfehler' });
    }
    if (!task) {
      return res.status(404).json({ error: 'Aufgabe nicht gefunden oder Zugriff verweigert' });
    }

    const eventDate = new Date(`${task.dueDate}T00:00:00`);
    const endDate = new Date(eventDate);
    endDate.setDate(endDate.getDate() + 1);

    const pad = (value) => String(value).padStart(2, '0');
    const formatDate = (date) => `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
    const formatDateTimeUtc = (date) => {
      return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;
    };

    const summary = `${task.subject} – ${task.topic}`;
    const description = task.description
      .replace(/\\/g, '\\\\')
      .replace(/\r\n/g, '\\n')
      .replace(/\n/g, '\\n')
      .replace(/,/g, '\\,')
      .replace(/;/g, '\\;');
    const dtstamp = formatDateTimeUtc(new Date());
    const uid = `task-${task.id}@hausaufgabenheft`;

    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Hausaufgabenheft//DE',
      'BEGIN:VEVENT',
      `UID:${uid}`,
      `SUMMARY:${summary}`,
      `DESCRIPTION:${description}`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART;VALUE=DATE:${formatDate(eventDate)}`,
      `DTEND;VALUE=DATE:${formatDate(endDate)}`,
      'END:VEVENT',
      'END:VCALENDAR'
    ].join('\r\n');

    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="hausaufgabe-${task.id}.ics"`);
    res.send(ics);
  });
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Server läuft auf http://localhost:${PORT}`);
});
