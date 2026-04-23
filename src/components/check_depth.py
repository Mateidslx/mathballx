
content = open('C:/workspace/ia_video/viral_factory/src/components/MathBallBattle.jsx', 'r', encoding='utf-8').read()
d = 0
for i, line in enumerate(content.split('\n')):
    c = line.split('//')[0] # ignore same-line comments
    prev_d = d
    d += c.count('(') - c.count(')')
    if d != prev_d:
        print(f"L{i+1}: Depth {prev_d} -> {d} | {line[:50]}")
