-- Every take keeps its length and the songs asked for: new takes save them.
ALTER TABLE mixtape_versions
    ALTER COLUMN minutes SET NOT NULL,
    ALTER COLUMN seeds   SET NOT NULL;