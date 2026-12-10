const list = document.getElementById('poll-list');
const status = document.getElementById('status');
const reload = document.getElementById('reload');
const format = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Zurich', dateStyle: 'medium', timeStyle: 'medium'
});
async function load() {
  reload.disabled = true;
  status.textContent = 'Loading…';
  try {
    const response = await fetch('/api/admin/polls', {cache: 'no-store'});
    if (!response.ok) throw new Error('Could not load polls.');
    const polls = await response.json();
    list.replaceChildren();
    polls.forEach(poll => {
      const row = document.createElement('tr');
      const title = document.createElement('td'); title.textContent = poll.title;
      const linkCell = document.createElement('td');
      const link = document.createElement('a'); link.href = '/#' + encodeURIComponent(poll.id); link.textContent = poll.id; linkCell.append(link);
      const created = document.createElement('td'); created.textContent = poll.createdAt ? format.format(new Date(poll.createdAt)) : 'Unknown';
      const voters = document.createElement('td'); voters.textContent = String(poll.voters);
      row.append(title, linkCell, created, voters); list.append(row);
    });
    status.textContent = polls.length ? `${polls.length} poll(s)` : 'No polls yet.';
  } catch (error) { status.textContent = error.message; }
  finally { reload.disabled = false; }
}
reload.onclick = load;
load();
