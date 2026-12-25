-- Notifications in Helium, a Chromium browser that has its own push server instead of Google's.
-- Same checks as 088 (Turon Admin) and 091 (media tasks), with that one address added. The list stays
-- closed on purpose: our server posts to these addresses.
ALTER TABLE public.media_devices DROP CONSTRAINT IF EXISTS media_devices_endpoint_check;
ALTER TABLE public.media_devices ADD CONSTRAINT media_devices_endpoint_check CHECK (
  length(endpoint) <= 1000 AND
  endpoint ~ '^https://(fcm\.googleapis\.com|push\.helium\.computer|([a-z0-9-]+\.)+push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)/');

ALTER TABLE public.push_subscriptions DROP CONSTRAINT IF EXISTS push_subscriptions_device_check;
ALTER TABLE public.push_subscriptions ADD CONSTRAINT push_subscriptions_device_check CHECK (
  length(endpoint) <= 1000 AND (
    (endpoint ~ '^https://(fcm\.googleapis\.com|push\.helium\.computer|([a-z0-9-]+\.)+push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)/'
      AND p256dh IS NOT NULL AND p256dh ~ '^[A-Za-z0-9_-]{87}=?$'
      AND auth IS NOT NULL AND auth ~ '^[A-Za-z0-9_-]{22}(==)?$')
    OR (endpoint ~ '^fcm:[A-Za-z0-9_:-]+$' AND length(endpoint) BETWEEN 24 AND 904 AND p256dh IS NULL AND auth IS NULL)
  ));
