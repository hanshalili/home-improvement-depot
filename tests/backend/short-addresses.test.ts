import assert from "node:assert/strict";
import { test } from "node:test";
import catalog from "../../data/catalog.json";
import config from "../../next.config";

test("each collection also opens at its short address, such as /flooring", async () => {
  const redirects = new Map((await config.redirects!()).map(({ source, destination, permanent }) => [source, { destination, permanent }]));
  for (const { slug } of catalog.categories) assert.deepEqual(redirects.get(`/${slug}`), { destination: `/collections/${slug}`, permanent: true }, slug);
});
