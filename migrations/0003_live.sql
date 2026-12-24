-- A match scored point by point, as JSON: the sport, its rules and every tap. See shared/scoring.ts.
ALTER TABLE match ADD COLUMN live TEXT;
