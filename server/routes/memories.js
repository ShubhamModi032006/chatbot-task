import express from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { Memory } from '../models/Memory.js';

const router = express.Router();
router.use(requireAuth);

const updateMemorySchema = z.object({
  key: z.string().trim().min(1, 'Key cannot be empty').max(60).optional(),
  value: z.string().trim().min(1, 'Value cannot be empty').max(500),
});

function isValidId(id) {
  return mongoose.Types.ObjectId.isValid(id);
}

// GET /api/memories — list all memories for the logged-in user
router.get('/', async (req, res, next) => {
  try {
    const memories = await Memory.find({ userId: req.user._id })
      .sort({ updatedAt: -1 })
      .select('_id key value updatedAt');

    res.json({ memories });
  } catch (error) {
    next(error);
  }
});

// PUT /api/memories/:id — edit a memory owned by the logged-in user
router.put('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) {
      return res.status(400).json({ error: 'Invalid memory ID.' });
    }

    const parsed = updateMemorySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.errors[0].message });
    }

    const update = { value: parsed.data.value };
    if (parsed.data.key) {
      update.key = parsed.data.key.toLowerCase().replace(/\s+/g, '_');
    }

    const memory = await Memory.findOneAndUpdate(
      { _id: id, userId: req.user._id },
      update,
      { new: true, runValidators: true }
    );

    if (!memory) {
      return res.status(404).json({ error: 'Memory not found.' });
    }

    res.json({ memory });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        error: 'You already have a memory with that key.',
      });
    }
    next(error);
  }
});

// DELETE /api/memories/:id — delete a memory owned by the logged-in user
router.delete('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidId(id)) {
      return res.status(400).json({ error: 'Invalid memory ID.' });
    }

    const memory = await Memory.findOneAndDelete({
      _id: id,
      userId: req.user._id,
    });

    if (!memory) {
      return res.status(404).json({ error: 'Memory not found.' });
    }

    res.json({ message: 'Memory deleted.' });
  } catch (error) {
    next(error);
  }
});

export default router;
