const loginCard = document.getElementById('login-card');
const todoCard = document.getElementById('todo-card');
const usernameInput = document.getElementById('username');
const loginButton = document.getElementById('login-button');
const logoutButton = document.getElementById('logout-button');
const greeting = document.getElementById('greeting');
const tasksContainer = document.getElementById('tasks');
const addTaskButton = document.getElementById('add-task-button');
const subjectInput = document.getElementById('subject');
const topicInput = document.getElementById('topic');
const descriptionInput = document.getElementById('description');
const dueDateInput = document.getElementById('dueDate');
const formTitle = document.getElementById('form-title');
const cancelEditButton = document.getElementById('cancel-edit-button');
let editingTaskId = null;

const storageKey = 'hausaufgabenheft-username';

function formatGermanDate(dateString) {
  const date = new Date(dateString + 'T00:00:00');
  return date.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function showElement(element) {
  element.classList.remove('hidden');
}

function hideElement(element) {
  element.classList.add('hidden');
}

function getTodayDateString() {
  const today = new Date();
  return today.toISOString().split('T')[0];
}

todoCard.querySelector('input#dueDate').value = getTodayDateString();

function setUsername(username) {
  localStorage.setItem(storageKey, username);
  usernameInput.value = username;
  greeting.textContent = `Hallo ${username}`;
  showElement(todoCard);
  hideElement(loginCard);
  loadTasks(username);
}

function setFormMode(editing) {
  editingTaskId = editing ? editingTaskId : null;
  formTitle.textContent = editing ? 'Aufgabe bearbeiten' : 'Neue Hausaufgabe';
  addTaskButton.textContent = editing ? 'Aktualisieren' : 'Speichern';
  if (editing) {
    showElement(cancelEditButton);
  } else {
    hideElement(cancelEditButton);
  }
}

function exitEditMode() {
  editingTaskId = null;
  formTitle.textContent = 'Neue Hausaufgabe';
  addTaskButton.textContent = 'Speichern';
  hideElement(cancelEditButton);
  subjectInput.value = '';
  topicInput.value = '';
  descriptionInput.value = '';
  dueDateInput.value = getTodayDateString();
}

function clearUsername() {
  localStorage.removeItem(storageKey);
  usernameInput.value = '';
  hideElement(todoCard);
  showElement(loginCard);
  tasksContainer.innerHTML = '';
}

function getSavedUsername() {
  return localStorage.getItem(storageKey) || '';
}

async function loadTasks(username) {
  tasksContainer.innerHTML = '<p>Lade Hausaufgaben...</p>';
  try {
    const response = await fetch(`/api/tasks?username=${encodeURIComponent(username)}`);
    if (!response.ok) {
      throw new Error('Fehler beim Laden');
    }
    const tasks = await response.json();
    renderTasks(tasks);
  } catch (error) {
    tasksContainer.innerHTML = `<p>Fehler beim Laden der Hausaufgaben.</p>`;
  }
}

function renderTasks(tasks) {
  if (!tasks || tasks.length === 0) {
    tasksContainer.innerHTML = '<p>Keine Aufgaben gefunden. Lege eine neue Aufgabe an.</p>';
    return;
  }

  tasksContainer.innerHTML = '';
  const todayString = getTodayDateString();
  tasks.forEach((task) => {
    const overdue = task.dueDate < todayString;
    const card = document.createElement('article');
    card.className = `task-card${overdue ? ' overdue' : ''}`;

    card.innerHTML = `
      <header>
        <div>
          <h4>${task.subject} – ${task.topic}</h4>
          <p>${task.description}</p>
        </div>
        <div class="badge">Fällig: ${formatGermanDate(task.dueDate)}</div>
      </header>
      <div class="task-actions">
        <button class="small-button" data-action="edit">Bearbeiten</button>
        <button class="small-button" data-action="delete">Löschen</button>
        <button class="small-button" data-action="download">Kalender</button>
      </div>
    `;

    card.querySelector('[data-action="edit"]').addEventListener('click', () => {
      subjectInput.value = task.subject;
      topicInput.value = task.topic;
      descriptionInput.value = task.description;
      dueDateInput.value = task.dueDate;
      editingTaskId = task.id;
      setFormMode(true);
    });

    card.querySelector('[data-action="delete"]').addEventListener('click', async () => {
      if (!confirm('Soll diese Aufgabe wirklich gelöscht werden?')) {
        return;
      }
      const username = getSavedUsername();
      try {
        const response = await fetch(`/api/tasks/${task.id}?username=${encodeURIComponent(username)}`, {
          method: 'DELETE'
        });
        if (!response.ok) {
          throw new Error('Fehler beim Löschen');
        }
        if (editingTaskId === task.id) {
          exitEditMode();
        }
        loadTasks(username);
      } catch (error) {
        alert('Fehler beim Löschen der Aufgabe. Bitte versuche es erneut.');
      }
    });

    card.querySelector('[data-action="download"]').addEventListener('click', async () => {
      const username = getSavedUsername();
      try {
        const response = await fetch(`/api/tasks/${task.id}/ics?username=${encodeURIComponent(username)}`);
        if (!response.ok) {
          throw new Error('Fehler beim Erzeugen der Kalenderdatei');
        }
        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `hausaufgabe-${task.id}.ics`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
      } catch (error) {
        alert('Fehler beim Herunterladen der Kalenderdatei. Bitte versuche es erneut.');
      }
    });

    tasksContainer.appendChild(card);
  });
}

loginButton.addEventListener('click', () => {
  const username = usernameInput.value.trim();
  if (!username) {
    alert('Bitte gib einen Benutzernamen ein.');
    return;
  }
  setUsername(username);
});

logoutButton.addEventListener('click', () => {
  clearUsername();
});

addTaskButton.addEventListener('click', async () => {
  const username = getSavedUsername();
  const subject = subjectInput.value.trim();
  const topic = topicInput.value.trim();
  const description = descriptionInput.value.trim();
  const dueDate = dueDateInput.value;

  if (!subject || !topic || !description || !dueDate) {
    alert('Bitte fülle alle Felder aus.');
    return;
  }

  const payload = { username, subject, topic, description, dueDate };
  try {
    let response;
    if (editingTaskId) {
      response = await fetch(`/api/tasks/${editingTaskId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
    } else {
      response = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
    }

    if (!response.ok) {
      throw new Error('Fehler beim Speichern');
    }
    exitEditMode();
    loadTasks(username);
  } catch (error) {
    alert('Fehler beim Speichern der Aufgabe. Bitte versuche es erneut.');
  }
});

cancelEditButton.addEventListener('click', exitEditMode);

window.addEventListener('DOMContentLoaded', () => {
  const saved = getSavedUsername();
  if (saved) {
    setUsername(saved);
  }
});
