-- Sample chargers, so the booking form is not empty.
-- Safe to run many times: a charger is added only when its name is not in the table yet.

INSERT INTO chargers (name, location)
SELECT seed.name, seed.location
  FROM (VALUES
    ('10 Clipstone Street (Shell Recharge)', 'Clipstone Street, London'),
    ('London - Canary Wharf Supercharger',   'Canada Square, London'),
    ('London-Westfield Supercharger',        'Ariel Way, London'),
    ('North Greenwich Supercharger',         'Waterview Drive, London'),
    ('TotalEnergies',                        'Southwood Lawn Road, London')
  ) AS seed(name, location)
 WHERE NOT EXISTS (
         SELECT 1 FROM chargers c WHERE c.name = seed.name
       );
