import assert from "node:assert/strict";
import test from "node:test";
import { isProductIndexable } from "../lib/seo/indexEligibility";

const image_url = "https://example.com/part.jpg";
test("unavailable and incomplete OEM parts are excluded", () => {
  assert.equal(isProductIndexable("parts", {price:null,stock_status_canon:"unavailable",availability_rank:9}), false);
  assert.equal(isProductIndexable("parts", {price:20,image_url,stock_status_canon:"unavailable",availability_rank:1}), false);
});
test("priced in-stock OEM parts qualify", () => {
  assert.equal(isProductIndexable("parts", {price:20,image_url,stock_status_canon:"in_stock"}), true);
});
test("refurbished offers require positive inventory and real image", () => {
  assert.equal(isProductIndexable("offers", {price:20,image_url,inventory_total:1}), true);
  assert.equal(isProductIndexable("offers", {price:20,image_url,inventory_total:0}), false);
  assert.equal(isProductIndexable("offers", {price:20,image_url:"https://example.com/imagecomingsoon.png",inventory_total:1}), false);
  assert.equal(isProductIndexable("offers", {price:0,image_url,inventory_total:1}), false);
  assert.equal(isProductIndexable("offers", null), false);
});
