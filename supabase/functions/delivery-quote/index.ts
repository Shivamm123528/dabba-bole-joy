// This function runs in Supabase. Map credentials and privileged inserts stay server-side.
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};
const reply = (status: number, body: object) =>
  new Response(JSON.stringify(body), { status, headers });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return reply(405, { message: "Use POST." });
  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const mapsKey = Deno.env.get("GOOGLE_ROUTES_API_KEY");
  const origin = Deno.env.get("KITCHEN_ADDRESS");
  if (!url || !anonKey || !serviceKey || !mapsKey || !origin)
    return reply(503, { message: "The kitchen has not configured delivery routing yet." });
  const authorization = req.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) return reply(401, { message: "Sign in to check delivery." });
  try {
    const auth = await fetch(url + "/auth/v1/user", { headers: { authorization, apikey: anonKey } });
    if (!auth.ok) return reply(401, { message: "Sign in again to check delivery." });
    const { id } = await auth.json();
    if (!id) return reply(401, { message: "Sign in again." });
    const input = await req.json().catch(() => null);
    const address = typeof input?.address === "string" ? input.address.trim() : "";
    if (address.length < 5 || address.length > 350)
      return reply(400, { message: "Enter a full delivery address with area and city." });
    const route = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
      method: "POST", signal: AbortSignal.timeout(10000),
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": mapsKey,
        "X-Goog-FieldMask": "routes.distanceMeters,geocodingResults.destination.partialMatch,geocodingResults.destination.geocoderStatus" },
      body: JSON.stringify({ origin: { address: origin }, destination: { address },
        travelMode: "DRIVE", routingPreference: "TRAFFIC_UNAWARE", regionCode: "IN" }),
    });
    if (!route.ok) return reply(422, { message: "Could not find a route. Check the address or try again later." });
    const data = await route.json();
    const meters = data.routes?.[0]?.distanceMeters;
    const match = data.geocodingResults?.destination;
    if (match?.partialMatch || match?.geocoderStatus?.code || !Number.isSafeInteger(meters) || meters < 0 || meters > 999000)
      return reply(422, { message: "Please include the building, road, locality, city and PIN code." });
    const admin = { apikey: serviceKey, Authorization: "Bearer " + serviceKey, "Content-Type": "application/json", Prefer: "return=representation" };
    const saved = await fetch(url + "/rest/v1/joy_delivery_quotes?select=id", {
      method: "POST", headers: admin, body: JSON.stringify({ user_id: id, address, meters }),
    });
    if (!saved.ok) return reply(503, { message: "Could not save the delivery quote. Please retry." });
    const [quote] = await saved.json();
    return reply(200, { id: quote.id, fee: Math.max(0, Math.round(meters / 100) - 30) * 4 });
  } catch {
    return reply(503, { message: "Delivery lookup is unavailable. Please try again." });
  }
});
