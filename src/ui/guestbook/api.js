const ROOT = `${import.meta.env.BASE_URL}api/guestbook`;

async function call(path, options) {
  let response;
  try {
    response = await fetch(`${ROOT}${path}`, options);
  } catch {
    throw new Error(
      "The guestbook can't be reached. Check your connection and try again.",
    );
  }
  const body = await response.json().catch(() => null);
  if (!response.ok || body === null)
    throw new Error(body?.error ?? "The guestbook isn't answering right now.");
  return body;
}

export const readNotes = () => call("");

export const leaveNote = (note) =>
  call("", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(note),
  });

export const pictureAddress = (file) =>
  `${ROOT}/pictures/${encodeURIComponent(file)}`;
