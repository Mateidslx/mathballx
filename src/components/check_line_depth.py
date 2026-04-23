
import re

content = open('C:/workspace/ia_video/viral_factory/src/components/MathBallBattle.jsx', 'r', encoding='utf-8').read()
d = 0
lines = content.split('\n')
for i, line in enumerate(lines):
    # Remove strings and comments for this line only
    c = line.split('//')[0]
    # Simple double quote removal
    c = "".join(re.split(r'\"[^\"]*\"', c))
    # Simple single quote removal
    c = "".join(re.split(r"\'[^\']*\'", c))
    # Simple backtick removal (only for single line)
    c = "".join(re.split(r'\`[^\`]*\`', c))

    d += c.count('(') - c.count(')')
    if d != 0:
        # Check if depth stays non-zero across multiple lines
        pass
    
    # If we are at the end of what should be a top-level block
    if i+1 == 1906:
        print(f"Paren Depth at line 1906: {d}")

d_curly = 0
for i, line in enumerate(lines):
    c = line.split('//')[0]
    d_curly += c.count('{') - c.count('}')
    if i+1 == 1906:
        print(f"Brace Depth at line 1906: {d_curly}")
