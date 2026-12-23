import mongoose from 'mongoose';

/**
 * Connects the Express app to MongoDB Atlas using MONGO_URI from .env.
 */
export async function connectDB() {
  const uri = process.env.MONGO_URI;

  if (!uri || uri.includes('<username>')) {
    console.error('Missing or placeholder MONGO_URI in server/.env');
    process.exit(1);
  }

  try {
    const conn = await mongoose.connect(uri);
    console.log(`MongoDB connected: ${conn.connection.host}`);
  } catch (error) {
    console.error('MongoDB connection error:', error.message);
    process.exit(1);
  }
}
