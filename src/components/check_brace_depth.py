
import re

content = open('C:/workspace/ia_video/viral_factory/src/components/MathBallBattle.jsx', 'r', encoding='utf-8').read()
d = 0
lines = content.split('\n')
for i, line in enumerate(lines):
    # Remove strings and comments for this line only
    c = line.split('//')[0]
    c = "".join(re.split(r'\"[^\"]*\"', c))
    c = "".join(re.split(r"\'[^\']*\'", c))
    c = "".join(re.split(r'\`[^\`]*\`', c))

    d += c.count('{') - c.count('}')
    
    if i+1 in [953, 954, 955, 1468, 1469, 1470, 1471, 1472, 1473]:
        print(f"L{i+1}: Brace Depth {d}")
