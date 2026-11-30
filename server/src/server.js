import mongoose from "mongoose";
import { defaultProducts } from "./data/defaultProducts.js";
import app from "./app.js";
import { config } from "./config.js";
import Product from "./models/Product.js";
import User from "./models/User.js";
import { ensureAdminUser } from "./services/adminBootstrap.js";

try {
  await mongoose.connect(config.mongoUri, {
    serverSelectionTimeoutMS: 10000,
  });
  const adminStatus = await ensureAdminUser(config);
  if ((await Product.countDocuments()) === 0) {
    await Product.bulkWrite(
      defaultProducts.map((product) => ({
        updateOne: {
          filter: { slug: product.id },
          update: {
            $set: {
              slug: product.id,
              number: product.number,
              name: product.name,
              colorway: product.colorway,
              description: product.description,
              image: product.image,
              demoPriceInr: product.demoPriceInr,
              availableSizes: product.availableSizes,
              unavailableSizes: product.unavailableSizes,
              accent: product.accent,
              active: true,
            },
          },
          upsert: true,
        },
      })),
    );
    console.info("Seeded default LEGENDS product catalog into empty database.");
  }
  console.info(
    `MongoDB connected: database="${mongoose.connection.name}", collection="${User.collection.name}"${adminStatus?.bootstrapped ? `, admin="${adminStatus.username}"` : ""}.`,
  );
  app.listen(config.port, config.host, () => {
    console.log(`LEGENDS API listening on http://${config.host}:${config.port} (${config.nodeEnv})`);
  });
} catch (error) {
  console.error("Could not start the LEGENDS API:", error.message);
  process.exitCode = 1;
}
