/** Gzip + base64url share links. Param name matches the Pages app template (`data`). */

export async function compressToBase64(obj) {
  const json = JSON.stringify(obj);
  const stream = new CompressionStream("gzip");
  // Read while writing. Waiting to read until after a large write can stall the stream.
  const done = new Response(stream.readable).arrayBuffer();
  const writer = stream.writable.getWriter();
  await writer.write(new TextEncoder().encode(json));
  await writer.close();
  const buf = await done;
  const bytes = new Uint8Array(buf);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function decompressFromBase64(b64) {
  const padded = b64.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const stream = new DecompressionStream("gzip");
  const done = new Response(stream.readable).arrayBuffer();
  const writer = stream.writable.getWriter();
  await writer.write(bytes);
  await writer.close();
  const buf = await done;
  return JSON.parse(new TextDecoder().decode(buf));
}

/** One schedule plus the people and pools it needs. */
export function shareBundle(state, schedule) {
  const poolIds = new Set(schedule.poolIds || []);
  if (schedule.useDefaultPool) {
    const def = (state.pools || []).find((pool) => pool.isDefault);
    if (def) poolIds.add(def.id);
  }
  const pools = (state.pools || []).filter((pool) => poolIds.has(pool.id));
  const personIds = new Set(schedule.personIds || []);
  for (const pool of pools) {
    for (const id of pool.personIds || []) personIds.add(id);
  }
  for (const assignment of schedule.assignments || []) {
    for (const id of assignment.personIds || []) personIds.add(id);
  }
  return {
    people: (state.people || []).filter((person) => personIds.has(person.id)),
    pools,
    schedule,
  };
}
