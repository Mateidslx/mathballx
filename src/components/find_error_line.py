
import re

content = open('C:/workspace/ia_video/viral_factory/src/components/MathBallBattle.jsx', 'r', encoding='utf-8').read()
d = 1 # Start at 1 (inside useEffect)
lines = content.split('\n')
for i, line in enumerate(lines):
    if i < 601: continue # Skip to renderLoop start
    if i > 1908: break
    
    # Remove strings and comments for this line only
    c = line.split('//')[0]
    c = "".join(re.split(r'\"[^\"]*\"', c))
    c = "".join(re.split(r"\'[^\']*\'", c))
    c = "".join(re.split(r'\`[^\`]*\`', c))

    prev_d = d
    d += c.count('(') - c.count(')')
    if d < 1 and prev_d >= 1:
        print(f"Paren Depth dropped to {d} at line {i+1}: {line[:60]}")
    
    if i+1 in [602, 603, 1905, 1906, 1913, 1914]:
         print(f"L{i+1}: Depth {d} | {line[:40]}")
