
import re
content = open('C:/workspace/ia_video/viral_factory/src/components/MathBallBattle.jsx', 'r', encoding='utf-8').read()
d = 0
lines = content.split('\n')
for i, line in enumerate(lines):
    c = line.split('//')[0]
    c = "".join(re.split(r'\"[^\"]*\"', c))
    c = "".join(re.split(r"\'[^\']*\'", c))
    # Handling backticks is tricky with re.split on single lines, but let's try
    c = "".join(re.split(r'\`[^\`]*\`', c))
    d += c.count('(') - c.count(')')
    if i+1 >= 1890 and i+1 <= 1910:
        print(f"L{i+1}: Paren {d}")
