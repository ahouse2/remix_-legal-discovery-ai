import os
import re

routes_dir = 'server/routes'
files = [f for f in os.listdir(routes_dir) if f.endswith('.ts')]

for filename in files:
    path = os.path.join(routes_dir, filename)
    with open(path, 'r') as f:
        content = f.read()
    
    # Remove import
    content = re.sub(r"import { authenticate } from '../middleware/auth\.js';\n", "", content)
    
    # Remove from router calls
    content = content.replace(', authenticate', '')
    
    # Replace req.uid with 'local-user'
    content = content.replace('req.uid', "'local-user'")
    
    with open(path, 'w') as f:
        f.write(content)

print(f"Processed {len(files)} files.")
