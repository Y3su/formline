// Scheduled fallback only. Reuse the same authenticated endpoints and saved checks as Actions.
export async function rescueResults(service, env, now = Date.now()) {
  async function request(query = '') {
    const res = await service.fetch(new Request(env.APP_ORIGIN + '/api/picks' + query, {
      method: query ? 'POST' : 'GET', redirect: 'manual',
      headers: { Authorization: 'Bearer ' + env.JOB_KEY, 'X-Formline-Job': 'results' }
    }));
    if (!res.ok) throw Error('Result sweep HTTP ' + res.status);
    return res.json();
  }
  const { last, pending } = await request();
  if (Date.parse(last) >= now - 18 * 60000) return 'recent';
  let remaining = 22;
  for (const i of pending) {
    if (!Number.isSafeInteger(i) || i < 0) throw Error('Invalid result group');
    let more;
    do {
      if (!remaining--) throw Error('Result backlog, resume next tick');
      ({more} = await request('?batch=' + i));
      if (typeof more !== 'boolean') throw Error('Invalid batch');
    } while (more);
  }
  const saved = await request('?complete=1');
  const check = await request();
  if (!(Date.parse(saved.last) >= now - 60000) || check.last !== saved.last ||
      check.reviewAt !== saved.last || check.trialAt !== saved.last) throw Error('Unverified sweep');
  return 'updated';
}
