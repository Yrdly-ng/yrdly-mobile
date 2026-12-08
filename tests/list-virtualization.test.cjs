const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');

const read = (file) => readFileSync(file, 'utf8');
const catalog = read('src/app/(tabs)/catalog.tsx');
const business = read('src/app/businesses/[id].tsx');
const postCard = read('src/components/posts/PostCard.tsx');
const eventCard = read('src/components/events/EventCard.tsx');

test('marketplace, events and places lists are FlashLists', () => {
  assert.doesNotMatch(catalog, /<FlatList/);
  assert.equal(catalog.match(/<FlashList\n/g).length, 3);
  // FlashList cells are equal columns; the card fills its cell instead of taking 48%.
  assert.doesNotMatch(catalog, /columnWrapperStyle|width: columns === 1 \? '100%' : '48%'/);
  assert.match(catalog, /index % 2 === 0 \? \{ marginRight: 7 \} : \{ marginLeft: 7 \}/);
});

test('a business catalog of any size scrolls as a virtualised grid', () => {
  assert.doesNotMatch(business, /<ScrollView|catalogItems\.map\(\(item\) => \{/);
  assert.match(business, /<FlashList\s+data=\{catalogRows\}\s+numColumns=\{2\}/);
  assert.match(business, /: \[\.\.\.catalogItems, \{ id: ADD_ITEM_ROW \} as CatalogItem\]/);
  assert.match(business, /item\.id === ADD_ITEM_ROW \?/);
});

test('recycled cards never show the previous item\'s state', () => {
  assert.match(postCard, /useRecyclingState\(false, \[post\.id\]\)/);
  assert.match(postCard, /\[activeImageIndex, setActiveImageIndex\] = useRecyclingState\(0, \[post\.id\]\)/);
  assert.match(eventCard, /\[saved, setSaved\] = useRecyclingState\(false, \[event\.id\]\)/);
  assert.match(catalog, /\[saved, setSaved\] = useRecyclingState\(false, \[item\.id\]\)/);
  // A late bookmark lookup for the previous event must not land on the recycled card.
  assert.match(catalog, /if \(active\) setSaved\(!!data\);/);
});

test('a listing opens instantly with the data its card already had', () => {
  const listing = read('src/app/marketplace/[id].tsx');
  assert.match(listing, /useState<Post \| null>\(\(\) => \(id \? localCache\.getPost\(id\) : null\)\)/);
  assert.match(listing, /const \[loading, setLoading\] = useState\(\(\) => !post\)/);
  // The full listing still loads and replaces the snapshot.
  assert.match(listing, /\.select\(`\*, user:public_profiles!posts_user_id_fkey\(\*\)`\)/);
  assert.match(catalog, /localCache\.putPost\(item\);\s*router\.push\(`\/marketplace\/\$\{item\.id\}`/);
});

test('swiping listing photos re-renders only when the photo changes', () => {
  const listing = read('src/app/marketplace/[id].tsx');
  assert.match(listing, /if \(index !== activeScrollIndex\) setActiveScrollIndex\(index\);/);
});
