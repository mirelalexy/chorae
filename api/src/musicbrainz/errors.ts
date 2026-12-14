// Separates MusicBrainz errors from server errors. In its own file so code
// that only checks for it does not load the client and its settings.
export class MusicBrainzError extends Error {}