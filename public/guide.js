/* What leftovers are good for. Used by the page (instant answers) and by the server (matching).
   Each entry: id, name, category, words people use for it (Hindi words too), uses [what for, who, what to do first],
   `instead` = things a buyer may ask for that this can replace, `care` = what to check, `controlled` = has legal limits on who may take it. */
(root => {
  const CATEGORIES = {
    machines: 'Machines', parts: 'Tools and spare parts', kitchen: 'Commercial kitchen', minerals: 'Ash, slag and stone', metal: 'Metal scrap',
    plastic: 'Plastic and rubber', paper: 'Paper, cloth and wood', bio: 'Farm and food leftovers', chemical: 'Oils and chemicals', electronics: 'Electronics and batteries'
  };
  const CONTROLLED = 'There are legal limits on who may take this. Deal only with a recycler authorised for it, and check with your State Pollution Control Board first.';
  const ENTRIES = [
    { id: 'bf-slag', name: 'Blast furnace slag', category: 'minerals', words: ['blast furnace slag', 'slag', 'ggbs', 'granulated slag', 'iron slag'],
      uses: [['Part of cement', 'Cement plants', 'Needs to be the granulated kind, dried and ground fine'], ['Concrete mix', 'Ready-mix concrete plants', 'Ground fine, with a test report'], ['Road base', 'Road contractors', 'Air-cooled kind, crushed and sieved']],
      instead: ['clinker', 'aggregate', 'gravel', 'road base'], care: 'Ask for a lab report. Buyers need to know how glassy and how fine it is.' },
    { id: 'steel-slag', name: 'Steel slag', category: 'minerals', words: ['steel slag', 'ld slag', 'eaf slag', 'furnace slag'],
      uses: [['Road layers and asphalt', 'Road contractors', 'Weathered first, because fresh slag swells'], ['Rail track ballast', 'Railway contractors', 'Crushed to size and tested']],
      instead: ['aggregate', 'gravel', 'ballast', 'road base'], care: 'Fresh steel slag swells with water. It must be weathered before building on it.' },
    { id: 'fly-ash', name: 'Fly ash', category: 'minerals', words: ['fly ash', 'flyash', 'coal ash', 'pond ash', 'bottom ash', 'boiler ash', 'ash', 'rakh'],
      uses: [['Fly ash bricks and blocks', 'Brick and block makers', 'Keep it dry'], ['Part of cement', 'Cement plants', 'Dry, fine ash with a test report'], ['Filling for roads and low land', 'Road contractors', 'Needs approval for land filling']],
      instead: ['clay', 'topsoil', 'filler'], care: 'Move it in a closed tanker or wet and covered. The dust harms lungs.' },
    { id: 'foundry-sand', name: 'Used foundry sand', category: 'minerals', words: ['foundry sand', 'casting sand', 'moulding sand', 'molding sand', 'green sand'],
      uses: [['Concrete blocks and pavers', 'Block makers', 'Sieve out metal bits'], ['Base under floors and roads', 'Builders', 'Test for metals first'], ['New moulds', 'Foundries', 'Cleaned to remove the old binder']],
      instead: ['sand', 'river sand', 'm sand'], care: 'Sand with chemical binders can be hazardous. Get it tested.' },
    { id: 'stone-dust', name: 'Stone dust and marble slurry', category: 'minerals', words: ['stone dust', 'marble slurry', 'marble dust', 'granite dust', 'marble powder', 'quarry dust', 'granite slurry', 'marble'],
      uses: [['Tiles, blocks and pavers', 'Tile and block makers', 'Dry the slurry and break the lumps'], ['Filler in paint and plastic', 'Filler makers', 'Ground very fine, white marble only'], ['In place of some sand', 'Builders', 'Sieved']],
      instead: ['sand', 'river sand', 'm sand', 'filler', 'calcium carbonate'], care: 'Wear a mask. Stone dust harms lungs.' },
    { id: 'gypsum', name: 'By-product gypsum', category: 'minerals', words: ['gypsum', 'phosphogypsum', 'fgd gypsum', 'plaster waste', 'pop waste'],
      uses: [['Slows the setting of cement', 'Cement plants', 'Low moisture'], ['Plaster boards and blocks', 'Gypsum board makers', 'Washed and purified'], ['Improves salty soil', 'Farm supply shops', 'Tested as safe for farms']],
      instead: ['natural gypsum', 'plaster'], care: 'Gypsum from fertiliser plants can carry acid and traces of radioactivity. Test before any use.' },
    { id: 'debris', name: 'Building rubble', category: 'minerals', words: ['rubble', 'debris', 'construction waste', 'demolition waste', 'broken bricks', 'broken concrete', 'malba', 'old tiles'],
      uses: [['Crushed stone for road base', 'Recycling plants and road contractors', 'Take out wood, steel and plastic'], ['Paver blocks', 'Block makers', 'Crushed and sieved'], ['Filling for floors', 'Builders', 'Clean rubble only']],
      instead: ['aggregate', 'gravel', 'murum', 'filling'], care: 'Keep out asbestos sheets. They need special disposal.' },
    { id: 'glass', name: 'Broken glass', category: 'minerals', words: ['glass', 'broken glass', 'cullet', 'glass bottles', 'kanch'],
      uses: [['Melted into new glass', 'Glass makers', 'Sorted by colour, no ceramics'], ['Foam glass and tiles', 'Tile makers', 'Crushed']],
      instead: ['silica sand', 'silica'], care: 'Window glass and bottle glass melt differently. Keep them apart.' },

    { id: 'steel-scrap', name: 'Iron and steel scrap', category: 'metal', words: ['steel scrap', 'iron scrap', 'ms scrap', 'metal scrap', 'scrap metal', 'sheet cuttings', 'punching scrap', 'loha', 'iron', 'rebar', 'sariya', 'turning', 'swarf', 'metal chips'],
      uses: [['Melted into new steel', 'Steel mills with electric furnaces', 'Sort by grade, no sealed cylinders'], ['Castings', 'Foundries', 'Clean and cut to size'], ['Small brackets and washers', 'Small fabricators', 'Flat offcuts of known grade']],
      instead: ['sponge iron', 'pig iron', 'billet'], care: 'Oily chips are worth less and can catch fire. Drain the oil first.' },
    { id: 'aluminium', name: 'Aluminium scrap', category: 'metal', words: ['aluminium', 'aluminum', 'aluminium scrap', 'aluminium offcuts', 'aluminium cans'],
      uses: [['Melted into ingots', 'Aluminium recyclers', 'Keep alloys apart'], ['Die-cast parts', 'Die casters', 'Clean, known alloy']],
      instead: ['aluminium ingot'], care: 'Mixing alloys lowers the price a lot.' },
    { id: 'copper', name: 'Copper and brass scrap', category: 'metal', words: ['copper', 'brass', 'copper wire', 'copper scrap', 'brass scrap', 'tamba', 'peetal', 'cable scrap', 'old wires'],
      uses: [['New wire and rods', 'Copper recyclers', 'Strip the plastic, never burn it'], ['Taps and fittings', 'Brass part makers', 'Keep brass and copper apart']],
      instead: ['copper rod', 'brass rod'], care: 'Burning cable to get copper is illegal and gives off poisonous smoke.' },
    { id: 'mill-scale', name: 'Mill scale', category: 'metal', words: ['mill scale', 'iron oxide', 'rolling scale'],
      uses: [['Iron source in cement', 'Cement plants', 'Low oil'], ['Back into the furnace', 'Sinter and steel plants', 'Pressed into lumps'], ['Ferro alloys and counterweights', 'Ferro alloy makers', 'Dry']],
      instead: ['iron ore', 'iron ore fines'], care: 'Oily scale can count as hazardous waste. Get the oil content tested.' },
    { id: 'drums', name: 'Empty drums and containers', category: 'metal', words: ['drums', 'empty drums', 'barrels', 'jerry cans', 'ibc', 'ibc tank', 'containers'],
      uses: [['Used again for storage', 'Drum reconditioners', 'Know what was inside'], ['Steel or plastic recycling', 'Recyclers', 'Cleaned and crushed']],
      instead: ['storage drum', 'tank'], care: 'Never use old chemical drums for food or water.', controlled: 'If the drums held hazardous chemicals, only an authorised unit may clean or recycle them.' },

    { id: 'pet', name: 'PET bottles and flakes', category: 'plastic', words: ['pet', 'pet bottles', 'plastic bottles', 'pet flakes', 'bottle scrap'],
      uses: [['Polyester fibre for clothes and filling', 'Fibre makers', 'Remove caps and labels, wash'], ['Packing straps and sheets', 'Strap makers', 'Sorted by colour']],
      instead: ['polyester fibre', 'pet resin'], care: 'PVC mixed in spoils the whole batch.' },
    { id: 'hdpe', name: 'HDPE and PP scrap', category: 'plastic', words: ['hdpe', 'pp', 'polypropylene', 'plastic scrap', 'plastic offcuts', 'crates', 'plastic', 'regrind', 'moulding waste', 'runners'],
      uses: [['Plastic granules', 'Plastic recyclers', 'Sort by type and colour'], ['Pipes, crates and chairs', 'Moulding units', 'Ground and dry']],
      instead: ['plastic granules', 'granules', 'resin'], care: 'Recycled plastic must not touch food unless it is approved for that.' },
    { id: 'film', name: 'Plastic film and bags', category: 'plastic', words: ['film', 'ldpe', 'stretch wrap', 'polythene', 'plastic bags', 'packing film', 'shrink wrap'],
      uses: [['Bin bags and sheets', 'Film recyclers', 'Dry and free of tape'], ['Mixed into road bitumen', 'Road contractors', 'Shredded, clean and dry'], ['Fuel for cement kilns', 'Cement plants', 'Dirty film only']],
      instead: ['plastic granules', 'granules', 'bitumen modifier'], care: 'Wet or dirty film is worth very little. Keep it indoors.' },
    { id: 'tyres', name: 'Old tyres and rubber', category: 'plastic', words: ['tyre', 'tire', 'rubber', 'old tyres', 'conveyor belt', 'rubber scrap', 'tube'],
      uses: [['Rubber crumb for roads and mats', 'Tyre recyclers', 'Remove the rims'], ['Reclaimed rubber', 'Rubber goods makers', 'Sorted'], ['Retreading', 'Tyre retreaders', 'Only tyres with a sound body']],
      instead: ['crumb rubber', 'rubber crumb', 'rubber mats'], care: 'Do not burn tyres. Store them covered so mosquitoes do not breed.', controlled: 'Waste tyres should go to recyclers registered for them. Check with your State Pollution Control Board.' },

    { id: 'cardboard', name: 'Cardboard and paper', category: 'paper', words: ['cardboard', 'carton', 'paper', 'paper waste', 'newspaper', 'raddi', 'boxes', 'office paper', 'books'],
      uses: [['New paper and boxes', 'Paper mills', 'Dry, pressed into bales'], ['Used again as boxes', 'Small shops and movers', 'Flat and unbroken'], ['Egg trays', 'Moulded pulp makers', 'No plastic coating']],
      instead: ['pulp', 'packing material', 'packing boxes'], care: 'Keep it dry. Wet paper loses most of its price.' },
    { id: 'cloth', name: 'Cloth cuttings', category: 'paper', words: ['cloth', 'fabric', 'textile', 'cotton waste', 'cloth cuttings', 'fabric scrap', 'garment waste', 'katran', 'chindi', 'yarn waste', 'yarn'],
      uses: [['Cleaning rags', 'Workshops and garages', 'Cotton only, buttons removed'], ['Filling for mattresses and cushions', 'Mattress makers', 'Opened into fibre'], ['New yarn', 'Yarn recyclers in spinning towns', 'Sorted by colour and fibre'], ['Bags and quilts', 'Craft groups', 'Larger pieces']],
      instead: ['rags', 'cleaning rags', 'filling', 'cushion filling'], care: 'Sort cotton from polyester. Mixed cuttings sell for much less.' },
    { id: 'leather', name: 'Leather cuttings', category: 'paper', words: ['leather', 'leather scrap', 'leather cuttings', 'chamda'],
      uses: [['Key rings, wallets and patches', 'Craft makers', 'Sorted by size'], ['Leather board', 'Leather board makers', 'Clean and dry']],
      instead: ['leather board'], care: 'Most leather is tanned with chromium. Do not burn it or use it as manure.' },
    { id: 'pallets', name: 'Wooden pallets and offcuts', category: 'paper', words: ['pallet', 'pallets', 'wood', 'wooden crates', 'timber', 'wood offcuts', 'plywood', 'lakdi'],
      uses: [['Used again as pallets', 'Warehouses', 'Repair broken boards'], ['Furniture', 'Carpenters and cafes', 'Remove nails'], ['Chips for board or fuel', 'Board makers', 'No paint']],
      instead: ['timber', 'planks', 'firewood'], care: 'Do not burn painted or treated wood.' },
    { id: 'sawdust', name: 'Sawdust and wood shavings', category: 'paper', words: ['sawdust', 'wood shavings', 'wood dust', 'burada'],
      uses: [['Fuel briquettes', 'Briquette makers', 'Dry'], ['Mushroom growing', 'Mushroom farms', 'Untreated wood only'], ['Bedding for animals', 'Poultry and dairy farms', 'Untreated and dust free'], ['Particle board', 'Board makers', 'Sieved']],
      instead: ['firewood', 'coal', 'bedding', 'fuel'], care: 'Fine wood dust can explode. Keep it away from sparks.' },

    { id: 'rice-husk', name: 'Rice husk and its ash', category: 'bio', words: ['rice husk', 'husk', 'bhusi', 'rice husk ash', 'paddy husk', 'rha'],
      uses: [['Boiler fuel', 'Factories with boilers', 'Dry'], ['Ash in concrete', 'Concrete makers', 'Burnt in a controlled way and ground'], ['Keeps molten steel hot', 'Steel plants', 'Ash form'], ['Poultry bedding', 'Poultry farms', 'Clean husk']],
      instead: ['coal', 'fuel', 'bedding', 'silica', 'firewood'], care: 'The ash is very fine. Move it in closed bags.' },
    { id: 'bagasse', name: 'Sugarcane bagasse', category: 'bio', words: ['bagasse', 'sugarcane waste', 'ganna', 'cane waste', 'press mud', 'pressmud'],
      uses: [['Paper and tableware', 'Paper and plate makers', 'Short fibres removed'], ['Boiler fuel', 'Power and sugar plants', 'Dry'], ['Compost and biogas, from press mud', 'Biogas plants and farms', 'Fresh']],
      instead: ['pulp', 'wood pulp', 'fuel', 'coal', 'manure'], care: 'Stored bagasse can heat up and catch fire.' },
    { id: 'straw', name: 'Straw and crop stubble', category: 'bio', words: ['straw', 'stubble', 'parali', 'crop residue', 'bhusa', 'wheat straw', 'paddy straw'],
      uses: [['Cattle feed', 'Dairies', 'Dry, no mould'], ['Fuel pellets for power plants', 'Pellet makers', 'Baled'], ['Mushroom growing', 'Mushroom farms', 'Clean and soaked'], ['Packing material', 'Glass and pottery sellers', 'Dry']],
      instead: ['cattle feed', 'fodder', 'fuel', 'coal', 'packing material'], care: 'Baling and selling it also avoids the smoke from burning fields.' },
    { id: 'coconut', name: 'Coconut shell and husk', category: 'bio', words: ['coconut shell', 'coconut husk', 'coconut', 'coir', 'cocopeat', 'nariyal'],
      uses: [['Activated carbon for filters', 'Carbon makers', 'Clean dry shell'], ['Ropes, mats and mattresses', 'Coir makers', 'Husk'], ['Growing medium for plants', 'Nurseries', 'Husk pith, washed of salt']],
      instead: ['charcoal', 'peat', 'potting soil', 'activated carbon'], care: 'Wash the salt out before using it for plants.' },
    { id: 'brewery-grain', name: 'Brewery and mill grain', category: 'bio', words: ['spent grain', 'brewers grain', 'brewery waste', 'oil cake', 'khali', 'bran', 'chokar', 'ddgs'],
      uses: [['Cattle and fish feed', 'Dairies and feed makers', 'Use fresh or dry it'], ['Biogas', 'Biogas plants', 'Any condition']],
      instead: ['cattle feed', 'fodder', 'fish feed'], care: 'Wet grain spoils in a day or two. Find a buyer close by.' },
    { id: 'food-waste', name: 'Food and vegetable waste', category: 'bio', words: ['food waste', 'vegetable waste', 'kitchen waste', 'fruit waste', 'canteen waste', 'leftover food', 'peels', 'coffee grounds', 'tea waste', 'eggshell'],
      uses: [['Biogas for cooking', 'Biogas plants', 'No plastic'], ['Compost', 'Farms and nurseries', 'Mixed with dry leaves'], ['Insect feed for poultry meal', 'Insect farms', 'Fresh']],
      instead: ['manure', 'compost', 'fertiliser'], care: 'Food that is still safe to eat should go to a food bank, not here.' },

    { id: 'cooking-oil', name: 'Used cooking oil', category: 'chemical', words: ['cooking oil', 'used cooking oil', 'frying oil', 'fry oil', 'uco', 'tel'],
      uses: [['Biodiesel', 'Biodiesel makers', 'Cooled, filtered, in clean cans'], ['Soap and lubricants', 'Registered soap makers', 'Filtered']],
      instead: ['biodiesel feedstock', 'soap oil'], care: 'It must never go back into food.', controlled: 'Food businesses must give it only to collectors approved under the FSSAI RUCO scheme.' },
    { id: 'engine-oil', name: 'Used engine and machine oil', category: 'chemical', words: ['engine oil', 'used oil', 'waste oil', 'hydraulic oil', 'lubricant', 'burnt oil', 'gear oil', 'mobil'],
      uses: [['Cleaned into new lubricant', 'Authorised oil re-refiners', 'Do not mix with water or solvent']],
      instead: ['base oil'], care: 'One small spill spoils a lot of water. Store it on a tray under a roof.', controlled: CONTROLLED },
    { id: 'solvent', name: 'Used solvent and thinner', category: 'chemical', words: ['solvent', 'thinner', 'paint thinner', 'acetone', 'spent solvent', 'paint sludge', 'old paint'],
      uses: [['Distilled and used again', 'Authorised solvent recyclers', 'Keep each solvent apart'], ['Fuel for cement kilns', 'Authorised cement plants', 'By agreement only']],
      instead: ['cleaning solvent'], care: 'It burns easily and the fumes are harmful. Use closed drums.', controlled: CONTROLLED },
    { id: 'acid', name: 'Used acid', category: 'chemical', words: ['acid', 'spent acid', 'pickling acid', 'sulphuric acid', 'hydrochloric acid', 'hcl', 'tezaab'],
      uses: [['Fertiliser and water treatment salts', 'Authorised chemical makers', 'Known strength and metals'], ['Recovered and used again', 'Authorised acid recovery units', 'Kept free of oil']],
      instead: ['ferric chloride', 'ferrous sulphate'], care: 'It must travel in a proper tanker with trained people.', controlled: CONTROLLED },

    { id: 'ewaste', name: 'Old computers and electronics', category: 'electronics', words: ['computer', 'laptop', 'monitor', 'e-waste', 'ewaste', 'electronics', 'circuit board', 'pcb', 'printer', 'server', 'ups', 'phone'],
      uses: [['Repaired and used again', 'Refurbishers and schools', 'Wipe the data'], ['Spare parts', 'Repair shops', 'Working parts tested'], ['Metals recovered', 'Registered e-waste recyclers', 'Whole, not broken open']],
      instead: ['refurbished computer', 'spare parts'], care: 'Erase all data first. Never burn or break boards.', controlled: 'If it no longer works, give it only to a registered e-waste recycler.' },
    { id: 'battery', name: 'Old batteries', category: 'electronics', words: ['battery', 'batteries', 'lead acid', 'inverter battery', 'lithium', 'car battery'],
      uses: [['Lead, lithium and other metals recovered', 'Registered battery recyclers', 'Keep upright, cover the terminals'], ['Second life in storage', 'Battery refurbishers', 'Tested cells only']],
      instead: ['lead'], care: 'A damaged lithium battery can burst into flames. Do not open it.', controlled: 'Give old batteries only to a dealer or recycler registered for them.' },

    { id: 'workshop-machine', name: 'Workshop machine', category: 'machines', words: ['lathe', 'cnc', 'milling machine', 'drill machine', 'drilling machine', 'press', 'grinder', 'grinding machine', 'welding machine', 'injection moulding machine', 'bandsaw', 'saw', 'machine', 'packing machine', 'printing machine', 'loom', 'conveyor', 'compressor'],
      uses: [['Runs again in a smaller workshop', 'Small workshops and training colleges', 'Film it running, note the age and hours'], ['Repaired and resold', 'Machine rebuilders', 'List the faults honestly'], ['Motor, chuck and controls as spares', 'Repair shops', 'If one big part is broken'], ['Cast iron and steel', 'Foundries', 'Last choice: lowest price']],
      instead: ['lathe machine', 'training machine'], care: 'Drain oil and coolant before moving. Agree who pays for the crane.' },
    { id: 'motor', name: 'Motor, pump or gearbox', category: 'parts', words: ['motor', 'electric motor', 'pump', 'gearbox', 'valve', 'bearing', 'spare parts', 'spares', 'tools', 'dies', 'mould', 'cutting tools', 'pallet truck', 'forklift', 'trolley'],
      uses: [['Used as it is', 'Workshops with the same model', 'Show the name plate in a photo'], ['Rewound or repaired', 'Motor repair shops', 'Say what is wrong'], ['Copper and steel', 'Metal recyclers', 'Last choice']],
      instead: ['spare motor', 'replacement pump'], care: 'The name plate (power, speed, voltage) sells it. Photograph it clearly.' },
    { id: 'sewing', name: 'Sewing machine', category: 'machines', words: ['sewing machine', 'stitching machine', 'silai machine', 'overlock', 'silai'],
      uses: [['Runs again in a small unit', 'Tailors and garment units', 'Show a stitch sample'], ['Training', 'Skill centres and women\'s groups', 'Serviced'], ['Spare parts', 'Repair shops', 'Keep the head and motor together']],
      instead: ['tailoring machine'], care: 'Say if it is single or three phase.' },
    { id: 'generator', name: 'Generator or transformer', category: 'machines', words: ['generator', 'genset', 'dg set', 'transformer', 'inverter'],
      uses: [['Backup power for another site', 'Builders and event companies', 'Share the running hours'], ['Repaired and resold', 'Generator dealers', 'With service record'], ['Copper and steel', 'Authorised recyclers', 'Oil drained safely']],
      instead: ['backup power', 'dg'], care: 'Very old transformer oil can contain PCB, a poison. Test before draining.' },
    { id: 'oven', name: 'Commercial oven or mixer', category: 'kitchen', words: ['oven', 'dough mixer', 'mixer', 'bakery', 'tandoor', 'fryer', 'gas range', 'burner', 'restaurant equipment', 'hotel equipment', 'kitchen equipment', 'steel table', 'steel sink', 'utensils', 'coffee machine'],
      uses: [['Starts a new kitchen cheaply', 'New cafes, bakeries and cloud kitchens', 'Clean it and show it working'], ['Canteens', 'Schools, hostels and factories', 'Share the size and power'], ['Stainless steel', 'Metal recyclers', 'Last choice']],
      instead: ['baking oven', 'food mixer'], care: 'Get gas equipment checked for leaks before the next use.' },
    { id: 'cooling', name: 'Commercial fridge or AC', category: 'kitchen', words: ['fridge', 'refrigerator', 'freezer', 'deep freezer', 'cold room', 'chiller', 'ac', 'air conditioner', 'display counter', 'water cooler'],
      uses: [['Runs again in a small shop', 'Shops, cafes and dairies', 'Show the temperature it reaches'], ['Repaired and resold', 'Fridge mechanics', 'Say what is wrong'], ['Compressor and copper', 'Registered recyclers', 'Gas removed by a technician']],
      instead: ['cold storage', 'bottle cooler'], care: 'Never cut the pipes. The gas harms the air and needs a technician.' }
  ];

  const plain = s => ` ${String(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;
  const single = w => w.length < 4 || /(?:ss|us|gas)$/.test(w) ? w : w.replace(/ies$/, 'y').replace(/(ss|x|ch|sh)es$/, '$1').replace(/s$/, (s, at) => w[at - 1] === 's' ? s : '');
  const norm = s => plain(s).replace(/\w+/g, single);

  /* True when two words differ by one letter at most, or a swap: catches simple typing mistakes. */
  function close(a, b) {
    if (a === b) return true;
    if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1 || a[0] !== b[0]) return false;
    let i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    if (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2)) return true; // two letters swapped
    return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
  }

  const best = (text, phrases) => {
    const words = text.trim().split(' ');
    return Math.max(0, ...phrases.map(phrase => {
      const p = norm(phrase);
      if (text.includes(p)) return p.length * 2;
      return p.trim().split(' ').every(w => words.some(x => close(w, x))) ? p.length * 1.5 : 0;
    }));
  };
  const rank = (query, phrasesOf) => {
    const text = norm(query);
    if (!text.trim()) return [];
    return ENTRIES.map(e => [best(text, phrasesOf(e)), e]).filter(([s]) => s).sort((a, b) => b[0] - a[0]).map(([, e]) => e);
  };

  const guide = {
    CATEGORIES, ENTRIES, norm,
    byId: id => ENTRIES.find(e => e.id === id),
    /** "500 tonnes of slag" -> entries that describe it, best first. */
    find: query => rank(query, e => [e.name, ...e.words]),
    /** "river sand" -> leftovers that could be used in its place, best first. */
    replacements: query => rank(query, e => e.instead),
    /** The thing in `query` this entry can stand in for, or null. */
    standsInFor: (entry, query) => entry.instead.filter(w => norm(query).includes(norm(w))).sort((a, b) => b.length - a.length)[0] || null
  };
  if (typeof module === 'object') module.exports = guide;
  else root.Guide = guide;
})(this);
