-- Albums and songs always have an artist. Artist items are the only ones without.
-- Stop if any saved album or song has no artist.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 
        FROM taste_items 
        WHERE kind <> 'artist' 
            AND btrim(coalesce(artist, '')) = ''
    ) THEN
        RAISE EXCEPTION 'Some albums or songs in taste_items have no artist. Fix or delete them first.';
    END IF;
END $$;

ALTER TABLE taste_items 
ADD CONSTRAINT taste_items_artist_named
    CHECK (
        kind = 'artist' 
        OR btrim(coalesce(artist, '')) <> ''
    );