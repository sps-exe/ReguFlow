const express = require('express');
const router = express.Router();
const memoryStore = require('../config/memoryStore');
const mongoose = require('mongoose');
const Listing = require('../models/listing.model');
const Company = require('../models/company.model');

router.get('/', async (req, res) => {
  try {
    const { type, category, companyId } = req.query;

    if (mongoose.connection.readyState === 1) {
      const filter = {};
      if (type) filter.type = type.toUpperCase();
      if (category) filter.category = category;
      if (companyId) filter.company = companyId;

      const listings = await Listing.find(filter).populate('company').sort({ createdAt: -1 });
      return res.json({ success: true, count: listings.length, listings });
    }

    let listings = memoryStore.findListings(type ? { type: type.toUpperCase() } : {});
    if (category) listings = listings.filter(l => l.category === category);
    if (companyId) listings = listings.filter(l => (l.company?._id || l.company) === companyId);

    const populated = listings.map(l => memoryStore.findListingById(l._id));
    return res.json({ success: true, count: populated.length, listings: populated });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/', async (req, res) => {
  try {
    const { title, type, company: companyId, material, category, quantity, pricePerTon, frequency } = req.body;
    const useMongo = mongoose.connection.readyState === 1;
    const company = useMongo
      ? mongoose.isValidObjectId(companyId) && await Company.findById(companyId)
      : memoryStore.findCompanyById(companyId);
    if (!company) return res.status(400).json({ success: false, error: 'Unknown company' });
    if ([title, material].some(text => String(text ?? '').length > 80)) return res.status(400).json({ success: false, error: 'Keep the title and material under 80 letters' });
    // The demo keeps everything in memory, so a public copy must not grow without end.
    if (!useMongo && memoryStore.listings.length >= 200) return res.status(429).json({ success: false, error: 'The demo is full. Reset it to add more.' });
    if (!(Number(quantity) > 0)) return res.status(400).json({ success: false, error: 'Quantity must be a positive number' });
    if (!(Number(pricePerTon) >= 0)) return res.status(400).json({ success: false, error: 'Price must be zero or more' });

    // The Mongoose model holds the remaining rules (required text, allowed types and categories) for both modes.
    const fields = {
      title, type, material, category, frequency,
      quantity: Number(quantity),
      pricePerTon: Number(pricePerTon),
      location: JSON.parse(JSON.stringify(company.location ?? {}))
    };
    const invalid = new Listing({ ...fields, company: useMongo ? companyId : new mongoose.Types.ObjectId() }).validateSync();
    if (invalid) return res.status(400).json({ success: false, error: invalid.message });

    const listing = useMongo
      ? await Listing.create({ ...fields, company: companyId })
      : memoryStore.createListing({ unit: 'Tons', ...fields, company: companyId });
    return res.status(201).json({ success: true, listing });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/:id', async (req, res) => {
  try {
    if (mongoose.connection.readyState === 1) {
      const listing = await Listing.findById(req.params.id).populate('company');
      if (!listing) return res.status(404).json({ success: false, error: 'Listing not found' });
      return res.json({ success: true, listing });
    }

    const listing = memoryStore.findListingById(req.params.id);
    if (!listing) return res.status(404).json({ success: false, error: 'Listing not found' });
    return res.json({ success: true, listing });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

module.exports = router;
