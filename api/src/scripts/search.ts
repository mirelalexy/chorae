import { searchSongs } from "../musicbrainz/search";

const query = process.argv.slice(2).join(" ");

if (query.trim().length < 2) {
    console.log('Usage: npm run search -- "vampire olivia"');
    process.exit(1);
}

const started = performance.now();
const songs = await searchSongs(query);
const ms = Math.round(performance.now() - started);

console.table(songs.map(({ title, artist, year }) => ({ title, artist, year })));
// The first search includes connecting, so it will be slower.
// Later searches are quicker.
console.log(`Searched in ${ms} ms`);