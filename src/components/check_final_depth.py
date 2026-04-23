
import re

content = open('C:/workspace/ia_video/viral_factory/src/components/MathBallBattle.jsx', 'r', encoding='utf-8').read()
d = 0 # Net depth tracker
lines = content.split('\n')
for i, line in enumerate(lines):
    # Remove strings and comments for this line only
    c = line.split('//')[0]
    c = "".join(re.split(r'\"[^\"]*\"', c))
    c = "".join(re.split(r"\'[^\']*\'", c))
    c = "".join(re.split(r'\`[^\`]*\`', c))

    prev_d = d
    d += c.count('(') - c.count(')')
    
    if i+1 >= 1890 and i+1 <= 1910:
        print(f"L{i+1}: Net Paren Depth {d} | {line[:40]}")

# Also check for brace depth
d_curly = 0
for i, line in enumerate(lines):
    c = line.split('//')[0]
    d_curly += c.count('{') - c.count('}')
    if i+1 >= 1890 and i+1 <= 1910:
        print(f"L{i+1}: Net Curly Depth {d_curly} | {line[:40]}")
