-- How MusicBrainz tells apart artists who share a name.
-- Rae only reads names, so she gets this next to the name of an artist to avoid.
ALTER TABLE avoided_artists ADD COLUMN disambiguation text;