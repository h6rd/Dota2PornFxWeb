const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, 'gallery');
const list = fs.readdirSync(dir).filter((f) => /\.(png|jpe?g|webp)$/i.test(f)).sort()
  .map((file) => ({ name: path.parse(file).name.replace(/[_-]+/g, ' '), file }));
fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify(list, null, 2));
console.log(list.length + ' presets');