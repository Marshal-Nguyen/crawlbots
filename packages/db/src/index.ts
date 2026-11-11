import { dbRepository } from './repository';

export async function seedDatabase() {
  console.log('Seeding Commerce Research Hub initial database...');
  const workspaces = await dbRepository.getWorkspaces();
  const products = await dbRepository.getProducts();
  const stores = await dbRepository.getStores();
  const ads = await dbRepository.getAds();
  const experiments = await dbRepository.getExperiments();

  console.log(`✅ Loaded ${workspaces.length} workspaces`);
  console.log(`✅ Loaded ${stores.length} stores`);
  console.log(`✅ Loaded ${products.length} products with snapshots`);
  console.log(`✅ Loaded ${ads.length} ad creatives`);
  console.log(`✅ Loaded ${experiments.length} active experiments`);
  console.log('🚀 Database ready!');
}

export * from './schema';
export * from './seed-data';
export * from './repository';
