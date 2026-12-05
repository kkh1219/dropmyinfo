from pathlib import Path
root=Path(__file__).parent
text=(root/'template.html').read_text()
text=text.replace('<!--STYLE-->','<style>\n'+(root/'style.css').read_text()+'\n'+(root/'experience.css').read_text()+'\n</style>')
text=text.replace('<!--THREE-->','<script>\nwindow.THREE={};(function(exports){\n'+(root/'assets/three.cjs').read_text()+'\n})(window.THREE);\n</script>')
text=text.replace('<!--LUCIDE-->','<script>\n'+(root/'assets/lucide.min.js').read_text()+'\n</script>')
text=text.replace('<!--APP-->','<script>\n'+'\n'.join((root/n).read_text() for n in ['data.js','map.js','experience.js','app.js'])+'\n</script>')
(root/'index.html').write_text(text)
print(f'Built {root / "index.html"}: {len(text.encode()):,} bytes')
