from fastapi import FastAPI, APIRouter, HTTPException, Depends, File, UploadFile, Form, BackgroundTasks, Response, Request
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field, EmailStr
from typing import List, Optional, Dict, Any
import uuid
from datetime import datetime, timezone, timedelta
import bcrypt
from jose import JWTError, jwt
import base64
import io
import json
import httpx
from PIL import Image
from colorthief import ColorThief
import aiofiles

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# JWT Config
JWT_SECRET = os.environ.get('JWT_SECRET', 'default-secret-key')
JWT_ALGORITHM = os.environ.get('JWT_ALGORITHM', 'HS256')
ACCESS_TOKEN_EXPIRE_HOURS = 24 * 7  # 7 days

# Create the main app
app = FastAPI(title="Retail Media Creative Builder")

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")

security = HTTPBearer(auto_error=False)

# Configure logging
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

# ==================== MODELS ====================

class UserRegister(BaseModel):
    email: EmailStr
    password: str
    name: str

class UserLogin(BaseModel):
    email: EmailStr
    password: str

class UserResponse(BaseModel):
    id: str
    email: str
    name: str
    picture: Optional[str] = None
    created_at: str

class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse

class ProjectCreate(BaseModel):
    name: str
    description: Optional[str] = ""

class ProjectResponse(BaseModel):
    id: str
    user_id: str
    name: str
    description: str
    created_at: str
    updated_at: str

class CreativeInput(BaseModel):
    project_id: str
    headline: Optional[str] = ""
    sub_headline: Optional[str] = ""
    price: Optional[str] = ""
    promotion_end_date: Optional[str] = ""
    brand_colors: Optional[List[str]] = []
    format_type: str = "1:1"  # 1:1, 9:16, 4:5, 1.9:1
    packshot_ids: Optional[List[str]] = []
    logo_id: Optional[str] = None
    background_id: Optional[str] = None
    background_color: Optional[str] = None

class LayoutElement(BaseModel):
    id: str
    type: str  # packshot, logo, headline, subheadline, price, valuetile, background
    x: float
    y: float
    width: float
    height: float
    z_index: int
    content: Optional[str] = None
    font_size: Optional[int] = None
    font_family: Optional[str] = None
    font_weight: Optional[str] = None
    color: Optional[str] = None
    background_color: Optional[str] = None
    image_url: Optional[str] = None
    locked: bool = False
    rotation: float = 0

class LayoutBlueprint(BaseModel):
    id: str
    elements: List[LayoutElement]
    canvas_width: int
    canvas_height: int
    format_type: str
    background_color: str
    validation_errors: List[Dict[str, Any]] = []
    validation_warnings: List[Dict[str, Any]] = []

class CreativeResponse(BaseModel):
    id: str
    project_id: str
    user_id: str
    input_data: Dict[str, Any]
    layouts: List[Dict[str, Any]]
    selected_layout_index: int = 0
    created_at: str
    updated_at: str

class ValidationResult(BaseModel):
    is_valid: bool
    errors: List[Dict[str, str]]
    warnings: List[Dict[str, str]]
    auto_fixes: List[Dict[str, Any]] = []

class AssetResponse(BaseModel):
    id: str
    user_id: str
    asset_type: str  # packshot, logo, background
    filename: str
    data_url: str
    dominant_colors: List[str] = []
    width: int = 0
    height: int = 0
    created_at: str

# ==================== AUTH HELPERS ====================

def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode('utf-8'), bcrypt.gensalt()).decode('utf-8')

def verify_password(password: str, hashed: str) -> bool:
    return bcrypt.checkpw(password.encode('utf-8'), hashed.encode('utf-8'))

def create_access_token(data: dict, expires_delta: timedelta = None):
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + (expires_delta or timedelta(hours=ACCESS_TOKEN_EXPIRE_HOURS))
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, JWT_SECRET, algorithm=JWT_ALGORITHM)

async def get_current_user(request: Request, credentials: HTTPAuthorizationCredentials = Depends(security)):
    # Try cookie first
    session_token = request.cookies.get("session_token")
    
    if session_token:
        # Check session in database (for Google OAuth)
        session = await db.user_sessions.find_one({"session_token": session_token})
        if session and datetime.fromisoformat(session["expires_at"]) > datetime.now(timezone.utc):
            user = await db.users.find_one({"id": session["user_id"]})
            if user:
                return user
    
    # Try Bearer token (JWT)
    if credentials:
        try:
            payload = jwt.decode(credentials.credentials, JWT_SECRET, algorithms=[JWT_ALGORITHM])
            user_id = payload.get("sub")
            if user_id:
                user = await db.users.find_one({"id": user_id})
                if user:
                    return user
        except JWTError:
            pass
    
    raise HTTPException(status_code=401, detail="Not authenticated")

# ==================== AUTH ENDPOINTS ====================

@api_router.post("/auth/register", response_model=TokenResponse)
async def register(user_data: UserRegister, background_tasks: BackgroundTasks):
    existing = await db.users.find_one({"email": user_data.email})
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")
    
    user_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc).isoformat()
    
    user_doc = {
        "id": user_id,
        "email": user_data.email,
        "name": user_data.name,
        "password_hash": hash_password(user_data.password),
        "picture": None,
        "created_at": now
    }
    
    await db.users.insert_one(user_doc)
    
    access_token = create_access_token({"sub": user_id})
    
    # Send welcome email in background (implement if SendGrid configured)
    # background_tasks.add_task(send_welcome_email, user_data.email, user_data.name)
    
    return TokenResponse(
        access_token=access_token,
        user=UserResponse(
            id=user_id,
            email=user_data.email,
            name=user_data.name,
            picture=None,
            created_at=now
        )
    )

@api_router.post("/auth/login", response_model=TokenResponse)
async def login(user_data: UserLogin, response: Response, background_tasks: BackgroundTasks):
    user = await db.users.find_one({"email": user_data.email})
    if not user or not user.get("password_hash"):
        raise HTTPException(status_code=401, detail="Invalid credentials")
    
    if not verify_password(user_data.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid credentials")
    
    access_token = create_access_token({"sub": user["id"]})
    
    # Set cookie for convenience
    response.set_cookie(
        key="session_token",
        value=access_token,
        httponly=True,
        secure=True,
        samesite="none",
        max_age=ACCESS_TOKEN_EXPIRE_HOURS * 3600
    )
    
    return TokenResponse(
        access_token=access_token,
        user=UserResponse(
            id=user["id"],
            email=user["email"],
            name=user["name"],
            picture=user.get("picture"),
            created_at=user["created_at"]
        )
    )

@api_router.get("/auth/session")
async def get_session_from_emergent(request: Request):
    """Exchange Emergent session_id for user data"""
    session_id = request.headers.get("X-Session-ID")
    if not session_id:
        raise HTTPException(status_code=400, detail="Missing X-Session-ID header")
    
    async with httpx.AsyncClient() as client:
        resp = await client.get(
            "https://demobackend.emergentagent.com/auth/v1/env/oauth/session-data",
            headers={"X-Session-ID": session_id}
        )
        if resp.status_code != 200:
            raise HTTPException(status_code=401, detail="Invalid session")
        
        user_data = resp.json()
    
    # Check if user exists
    user = await db.users.find_one({"email": user_data["email"]})
    
    if not user:
        # Create new user
        user_id = str(uuid.uuid4())
        now = datetime.now(timezone.utc).isoformat()
        user = {
            "id": user_id,
            "email": user_data["email"],
            "name": user_data["name"],
            "picture": user_data.get("picture"),
            "created_at": now
        }
        await db.users.insert_one(user)
    
    # Create session
    session_token = str(uuid.uuid4())
    expires_at = (datetime.now(timezone.utc) + timedelta(days=7)).isoformat()
    
    await db.user_sessions.insert_one({
        "user_id": user["id"],
        "session_token": session_token,
        "expires_at": expires_at,
        "created_at": datetime.now(timezone.utc).isoformat()
    })
    
    return {
        "id": user["id"],
        "email": user["email"],
        "name": user["name"],
        "picture": user.get("picture"),
        "session_token": session_token
    }

@api_router.get("/auth/me", response_model=UserResponse)
async def get_me(user: dict = Depends(get_current_user)):
    return UserResponse(
        id=user["id"],
        email=user["email"],
        name=user["name"],
        picture=user.get("picture"),
        created_at=user["created_at"]
    )

@api_router.post("/auth/logout")
async def logout(request: Request, response: Response):
    session_token = request.cookies.get("session_token")
    if session_token:
        await db.user_sessions.delete_one({"session_token": session_token})
    response.delete_cookie("session_token")
    return {"message": "Logged out"}

# ==================== ASSET ENDPOINTS ====================

@api_router.post("/assets/upload", response_model=AssetResponse)
async def upload_asset(
    file: UploadFile = File(...),
    asset_type: str = Form(...),
    user: dict = Depends(get_current_user)
):
    """Upload an asset (packshot, logo, or background)"""
    contents = await file.read()
    
    # Process image
    img = Image.open(io.BytesIO(contents))
    width, height = img.size
    
    # Extract dominant colors
    color_thief = ColorThief(io.BytesIO(contents))
    try:
        palette = color_thief.get_palette(color_count=5, quality=10)
        dominant_colors = [f"#{r:02x}{g:02x}{b:02x}" for r, g, b in palette]
    except:
        dominant_colors = ["#ffffff"]
    
    # Convert to base64 data URL
    img_format = "PNG" if file.filename.lower().endswith(".png") else "JPEG"
    buffered = io.BytesIO()
    if img.mode == 'RGBA' and img_format == 'JPEG':
        img = img.convert('RGB')
    img.save(buffered, format=img_format, quality=90)
    img_base64 = base64.b64encode(buffered.getvalue()).decode('utf-8')
    mime_type = f"image/{img_format.lower()}"
    data_url = f"data:{mime_type};base64,{img_base64}"
    
    asset_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc).isoformat()
    
    asset_doc = {
        "id": asset_id,
        "user_id": user["id"],
        "asset_type": asset_type,
        "filename": file.filename,
        "data_url": data_url,
        "dominant_colors": dominant_colors,
        "width": width,
        "height": height,
        "created_at": now
    }
    
    await db.assets.insert_one(asset_doc)
    
    return AssetResponse(**asset_doc)

@api_router.post("/assets/remove-background", response_model=AssetResponse)
async def remove_background(
    file: UploadFile = File(...),
    user: dict = Depends(get_current_user)
):
    """Remove background from an image using rembg"""
    from rembg import remove
    
    contents = await file.read()
    
    # Remove background
    input_img = Image.open(io.BytesIO(contents))
    output_img = remove(input_img)
    
    width, height = output_img.size
    
    # Convert to base64
    buffered = io.BytesIO()
    output_img.save(buffered, format="PNG")
    img_base64 = base64.b64encode(buffered.getvalue()).decode('utf-8')
    data_url = f"data:image/png;base64,{img_base64}"
    
    # Extract colors from original
    color_thief = ColorThief(io.BytesIO(contents))
    try:
        palette = color_thief.get_palette(color_count=5, quality=10)
        dominant_colors = [f"#{r:02x}{g:02x}{b:02x}" for r, g, b in palette]
    except:
        dominant_colors = ["#ffffff"]
    
    asset_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc).isoformat()
    
    asset_doc = {
        "id": asset_id,
        "user_id": user["id"],
        "asset_type": "packshot",
        "filename": f"bg_removed_{file.filename}",
        "data_url": data_url,
        "dominant_colors": dominant_colors,
        "width": width,
        "height": height,
        "created_at": now
    }
    
    await db.assets.insert_one(asset_doc)
    
    return AssetResponse(**asset_doc)

@api_router.get("/assets", response_model=List[AssetResponse])
async def get_assets(asset_type: Optional[str] = None, user: dict = Depends(get_current_user)):
    """Get user's assets"""
    query = {"user_id": user["id"]}
    if asset_type:
        query["asset_type"] = asset_type
    
    assets = await db.assets.find(query, {"_id": 0}).to_list(1000)
    return [AssetResponse(**a) for a in assets]

@api_router.delete("/assets/{asset_id}")
async def delete_asset(asset_id: str, user: dict = Depends(get_current_user)):
    result = await db.assets.delete_one({"id": asset_id, "user_id": user["id"]})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Asset not found")
    return {"message": "Asset deleted"}

# ==================== PROJECT ENDPOINTS ====================

@api_router.post("/projects", response_model=ProjectResponse)
async def create_project(project_data: ProjectCreate, user: dict = Depends(get_current_user)):
    project_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc).isoformat()
    
    project_doc = {
        "id": project_id,
        "user_id": user["id"],
        "name": project_data.name,
        "description": project_data.description or "",
        "created_at": now,
        "updated_at": now
    }
    
    await db.projects.insert_one(project_doc)
    return ProjectResponse(**project_doc)

@api_router.get("/projects", response_model=List[ProjectResponse])
async def get_projects(user: dict = Depends(get_current_user)):
    projects = await db.projects.find({"user_id": user["id"]}, {"_id": 0}).to_list(1000)
    return [ProjectResponse(**p) for p in projects]

@api_router.get("/projects/{project_id}", response_model=ProjectResponse)
async def get_project(project_id: str, user: dict = Depends(get_current_user)):
    project = await db.projects.find_one({"id": project_id, "user_id": user["id"]}, {"_id": 0})
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    return ProjectResponse(**project)

@api_router.delete("/projects/{project_id}")
async def delete_project(project_id: str, user: dict = Depends(get_current_user)):
    result = await db.projects.delete_one({"id": project_id, "user_id": user["id"]})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Project not found")
    # Also delete associated creatives
    await db.creatives.delete_many({"project_id": project_id})
    return {"message": "Project deleted"}

# ==================== AI LAYOUT GENERATION ====================

FORMAT_DIMENSIONS = {
    "1:1": (1080, 1080),
    "9:16": (1080, 1920),
    "4:5": (1080, 1350),
    "1.9:1": (1200, 628)
}

SAFE_ZONES = {
    "9:16": {"top": 200, "bottom": 250},
    "4:5": {"top": 150, "bottom": 200},
    "1:1": {"top": 50, "bottom": 50},
    "1.9:1": {"top": 30, "bottom": 30}
}

VALUE_TILE_POSITIONS = [
    "bottom-right",
    "bottom-left",
    "top-right"
]

async def generate_layout_with_ai(input_data: CreativeInput, assets: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Generate layout blueprints using Gemini AI"""
    from emergentintegrations.llm.chat import LlmChat, UserMessage
    
    api_key = os.environ.get('EMERGENT_LLM_KEY') or os.environ.get('GEMINI_API_KEY')
    
    width, height = FORMAT_DIMENSIONS.get(input_data.format_type, (1080, 1080))
    safe_zone = SAFE_ZONES.get(input_data.format_type, {"top": 50, "bottom": 50})
    
    # Build context about available assets
    asset_info = []
    if assets.get("packshots"):
        for i, ps in enumerate(assets["packshots"]):
            asset_info.append(f"Packshot {i+1}: {ps['width']}x{ps['height']}px")
    if assets.get("logo"):
        asset_info.append(f"Logo: {assets['logo']['width']}x{assets['logo']['height']}px")
    
    prompt = f"""You are an expert advertising creative designer. Generate 3 different JSON layout blueprints for a retail advertising creative.

Canvas: {width}x{height}px (format: {input_data.format_type})
Safe zones: Top {safe_zone['top']}px, Bottom {safe_zone['bottom']}px (no critical content)

Inputs:
- Headline: "{input_data.headline or 'Product Name'}"
- Sub-headline: "{input_data.sub_headline or ''}"
- Price: "{input_data.price or ''}"
- Promotion end date: "{input_data.promotion_end_date or ''}"
- Brand colors: {input_data.brand_colors or ['#1a1a2e', '#16213e', '#e94560']}
- Assets: {', '.join(asset_info) if asset_info else 'No packshots/logo uploaded yet'}

Rules:
1. Max 3 packshots allowed
2. Lead packshot must be prominent (at least 40% of canvas height)
3. No overlapping with safe zones for critical text
4. Price must be inside a value tile if present
5. Value tile allowed positions: bottom-right, bottom-left, top-right
6. Font sizes: headline 48-72px, subheadline 24-36px, price 36-48px
7. Use brand colors for backgrounds/accents
8. Ensure WCAG AA contrast (4.5:1 for text)

Return ONLY a JSON array with 3 layout variations. Each layout must have:
{{
  "id": "layout_1",
  "name": "Layout Name",
  "elements": [
    {{
      "id": "unique_id",
      "type": "packshot|logo|headline|subheadline|price|valuetile|background",
      "x": number (pixels from left),
      "y": number (pixels from top),
      "width": number,
      "height": number,
      "z_index": number,
      "content": "text content if text element",
      "font_size": number (for text),
      "font_family": "Inter|Space Grotesk|Manrope",
      "font_weight": "400|500|600|700",
      "color": "#hex",
      "background_color": "#hex (for valuetile)",
      "locked": boolean (true for required elements like valuetile position),
      "rotation": 0
    }}
  ],
  "canvas_width": {width},
  "canvas_height": {height},
  "format_type": "{input_data.format_type}",
  "background_color": "#hex"
}}

Create visually distinct layouts: one minimal, one bold, one balanced."""

    try:
        chat = LlmChat(
            api_key=api_key,
            session_id=str(uuid.uuid4()),
            system_message="You are an expert advertising designer. Return only valid JSON arrays."
        ).with_model("gemini", "gemini-2.5-flash")
        
        response = await chat.send_message(UserMessage(text=prompt))
        
        # Parse JSON from response
        json_str = response.strip()
        if json_str.startswith("```json"):
            json_str = json_str[7:]
        if json_str.startswith("```"):
            json_str = json_str[3:]
        if json_str.endswith("```"):
            json_str = json_str[:-3]
        
        layouts = json.loads(json_str.strip())
        return layouts
        
    except Exception as e:
        logger.error(f"AI layout generation failed: {e}")
        # Return a default layout
        return [generate_default_layout(input_data, width, height)]

def generate_default_layout(input_data: CreativeInput, width: int, height: int) -> Dict[str, Any]:
    """Generate a default layout when AI fails"""
    elements = []
    
    # Background
    bg_color = input_data.brand_colors[0] if input_data.brand_colors else "#1a1a2e"
    
    # Headline
    if input_data.headline:
        elements.append({
            "id": "headline_1",
            "type": "headline",
            "x": 40,
            "y": height * 0.1,
            "width": width - 80,
            "height": 80,
            "z_index": 10,
            "content": input_data.headline,
            "font_size": 56,
            "font_family": "Space Grotesk",
            "font_weight": "700",
            "color": "#ffffff",
            "locked": False,
            "rotation": 0
        })
    
    # Sub-headline
    if input_data.sub_headline:
        elements.append({
            "id": "subheadline_1",
            "type": "subheadline",
            "x": 40,
            "y": height * 0.2,
            "width": width - 80,
            "height": 40,
            "z_index": 10,
            "content": input_data.sub_headline,
            "font_size": 28,
            "font_family": "Inter",
            "font_weight": "400",
            "color": "#e0e0e0",
            "locked": False,
            "rotation": 0
        })
    
    # Packshot placeholder
    elements.append({
        "id": "packshot_1",
        "type": "packshot",
        "x": width * 0.15,
        "y": height * 0.3,
        "width": width * 0.7,
        "height": height * 0.45,
        "z_index": 5,
        "locked": False,
        "rotation": 0
    })
    
    # Value tile with price
    if input_data.price:
        tile_width = 200
        tile_height = 100
        elements.append({
            "id": "valuetile_1",
            "type": "valuetile",
            "x": width - tile_width - 40,
            "y": height - tile_height - 60,
            "width": tile_width,
            "height": tile_height,
            "z_index": 15,
            "background_color": input_data.brand_colors[2] if len(input_data.brand_colors) > 2 else "#e94560",
            "locked": True,
            "rotation": 0
        })
        elements.append({
            "id": "price_1",
            "type": "price",
            "x": width - tile_width - 20,
            "y": height - tile_height - 30,
            "width": tile_width - 40,
            "height": 60,
            "z_index": 16,
            "content": input_data.price,
            "font_size": 42,
            "font_family": "Space Grotesk",
            "font_weight": "700",
            "color": "#ffffff",
            "locked": True,
            "rotation": 0
        })
    
    return {
        "id": "default_layout",
        "name": "Default Layout",
        "elements": elements,
        "canvas_width": width,
        "canvas_height": height,
        "format_type": input_data.format_type,
        "background_color": bg_color
    }

# ==================== VALIDATION ENGINE ====================

def calculate_contrast_ratio(color1: str, color2: str) -> float:
    """Calculate WCAG contrast ratio between two hex colors"""
    def hex_to_rgb(hex_color: str):
        hex_color = hex_color.lstrip('#')
        return tuple(int(hex_color[i:i+2], 16) for i in (0, 2, 4))
    
    def get_luminance(rgb):
        r, g, b = [x / 255 for x in rgb]
        r = r / 12.92 if r <= 0.03928 else ((r + 0.055) / 1.055) ** 2.4
        g = g / 12.92 if g <= 0.03928 else ((g + 0.055) / 1.055) ** 2.4
        b = b / 12.92 if b <= 0.03928 else ((b + 0.055) / 1.055) ** 2.4
        return 0.2126 * r + 0.7152 * g + 0.0722 * b
    
    try:
        l1 = get_luminance(hex_to_rgb(color1))
        l2 = get_luminance(hex_to_rgb(color2))
        lighter = max(l1, l2)
        darker = min(l1, l2)
        return (lighter + 0.05) / (darker + 0.05)
    except:
        return 4.5  # Default to passing

def validate_layout(layout: Dict[str, Any], input_data: CreativeInput) -> ValidationResult:
    """Validate a layout against retailer guidelines"""
    errors = []
    warnings = []
    auto_fixes = []
    
    elements = layout.get("elements", [])
    canvas_width = layout.get("canvas_width", 1080)
    canvas_height = layout.get("canvas_height", 1080)
    format_type = layout.get("format_type", "1:1")
    bg_color = layout.get("background_color", "#1a1a2e")
    safe_zone = SAFE_ZONES.get(format_type, {"top": 50, "bottom": 50})
    
    packshots = [e for e in elements if e.get("type") == "packshot"]
    headlines = [e for e in elements if e.get("type") == "headline"]
    valuetiles = [e for e in elements if e.get("type") == "valuetile"]
    prices = [e for e in elements if e.get("type") == "price"]
    
    # Rule 1: Max 3 packshots
    if len(packshots) > 3:
        errors.append({"rule": "packshot_count", "message": "Maximum 3 packshots allowed"})
    
    # Rule 2: At least one packshot required
    if len(packshots) == 0:
        warnings.append({"rule": "packshot_required", "message": "At least one packshot is recommended"})
    
    # Rule 3: Check safe zones for critical content
    for elem in elements:
        elem_type = elem.get("type", "")
        y = elem.get("y", 0)
        height = elem.get("height", 0)
        
        if elem_type in ["headline", "logo", "valuetile"]:
            # Top safe zone
            if y < safe_zone.get("top", 0):
                warnings.append({
                    "rule": "safe_zone_top",
                    "message": f"{elem_type} is in top safe zone ({safe_zone['top']}px)",
                    "element_id": elem.get("id")
                })
            
            # Bottom safe zone
            if y + height > canvas_height - safe_zone.get("bottom", 0):
                if elem_type == "valuetile":
                    pass  # Value tiles are often at bottom
                else:
                    warnings.append({
                        "rule": "safe_zone_bottom",
                        "message": f"{elem_type} is in bottom safe zone ({safe_zone['bottom']}px)",
                        "element_id": elem.get("id")
                    })
    
    # Rule 4: Text contrast check
    for elem in elements:
        if elem.get("type") in ["headline", "subheadline", "price"]:
            text_color = elem.get("color", "#ffffff")
            contrast = calculate_contrast_ratio(text_color, bg_color)
            if contrast < 4.5:
                errors.append({
                    "rule": "contrast",
                    "message": f"Text contrast ratio {contrast:.2f} is below WCAG AA (4.5:1)",
                    "element_id": elem.get("id")
                })
                # Suggest auto-fix
                auto_fixes.append({
                    "element_id": elem.get("id"),
                    "fix": "change_color",
                    "suggested_color": "#ffffff" if contrast < 4.5 else text_color
                })
    
    # Rule 5: Price must be inside value tile
    if prices and valuetiles:
        for price in prices:
            inside_tile = False
            px, py = price.get("x", 0), price.get("y", 0)
            pw, ph = price.get("width", 0), price.get("height", 0)
            
            for tile in valuetiles:
                tx, ty = tile.get("x", 0), tile.get("y", 0)
                tw, th = tile.get("width", 0), tile.get("height", 0)
                
                if px >= tx and py >= ty and px + pw <= tx + tw and py + ph <= ty + th:
                    inside_tile = True
                    break
            
            if not inside_tile:
                errors.append({
                    "rule": "price_in_tile",
                    "message": "Price must be positioned inside the value tile",
                    "element_id": price.get("id")
                })
    
    # Rule 6: Check forbidden claims in text
    forbidden_phrases = [
        "money back", "guarantee", "contest", "competition",
        "charity", "donate", "sustainable", "eco-friendly", "green"
    ]
    
    for elem in elements:
        content = elem.get("content", "").lower()
        for phrase in forbidden_phrases:
            if phrase in content:
                errors.append({
                    "rule": "forbidden_claim",
                    "message": f"Forbidden phrase '{phrase}' detected in {elem.get('type')}",
                    "element_id": elem.get("id")
                })
    
    # Rule 7: Font size accessibility
    for elem in elements:
        if elem.get("type") == "headline" and elem.get("font_size", 48) < 32:
            warnings.append({
                "rule": "font_size",
                "message": "Headline font size should be at least 32px for readability",
                "element_id": elem.get("id")
            })
        if elem.get("type") == "subheadline" and elem.get("font_size", 24) < 18:
            warnings.append({
                "rule": "font_size",
                "message": "Sub-headline font size should be at least 18px",
                "element_id": elem.get("id")
            })
    
    # Rule 8: Date format check (DD/MM)
    if input_data.promotion_end_date:
        import re
        if not re.match(r'^\d{2}/\d{2}(/\d{2,4})?$', input_data.promotion_end_date):
            warnings.append({
                "rule": "date_format",
                "message": "Promotion end date should be in DD/MM or DD/MM/YYYY format"
            })
    
    return ValidationResult(
        is_valid=len(errors) == 0,
        errors=errors,
        warnings=warnings,
        auto_fixes=auto_fixes
    )

# ==================== CREATIVE ENDPOINTS ====================

@api_router.post("/creatives/generate")
async def generate_creative(input_data: CreativeInput, user: dict = Depends(get_current_user)):
    """Generate creative layouts using AI"""
    # Fetch assets
    assets = {"packshots": [], "logo": None, "background": None}
    
    if input_data.packshot_ids:
        packshots = await db.assets.find({
            "id": {"$in": input_data.packshot_ids},
            "user_id": user["id"]
        }, {"_id": 0}).to_list(10)
        assets["packshots"] = packshots
    
    if input_data.logo_id:
        logo = await db.assets.find_one({"id": input_data.logo_id, "user_id": user["id"]}, {"_id": 0})
        assets["logo"] = logo
    
    if input_data.background_id:
        bg = await db.assets.find_one({"id": input_data.background_id, "user_id": user["id"]}, {"_id": 0})
        assets["background"] = bg
    
    # Generate layouts with AI
    layouts = await generate_layout_with_ai(input_data, assets)
    
    # Validate each layout
    validated_layouts = []
    for layout in layouts:
        validation = validate_layout(layout, input_data)
        layout["validation_errors"] = validation.errors
        layout["validation_warnings"] = validation.warnings
        layout["is_valid"] = validation.is_valid
        validated_layouts.append(layout)
    
    # Save creative
    creative_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc).isoformat()
    
    creative_doc = {
        "id": creative_id,
        "project_id": input_data.project_id,
        "user_id": user["id"],
        "input_data": input_data.model_dump(),
        "layouts": validated_layouts,
        "selected_layout_index": 0,
        "created_at": now,
        "updated_at": now
    }
    
    await db.creatives.insert_one(creative_doc)
    
    return creative_doc

@api_router.get("/creatives/{creative_id}")
async def get_creative(creative_id: str, user: dict = Depends(get_current_user)):
    creative = await db.creatives.find_one({"id": creative_id, "user_id": user["id"]}, {"_id": 0})
    if not creative:
        raise HTTPException(status_code=404, detail="Creative not found")
    return creative

@api_router.put("/creatives/{creative_id}/layout")
async def update_creative_layout(
    creative_id: str,
    layout_index: int,
    updated_layout: Dict[str, Any],
    user: dict = Depends(get_current_user)
):
    """Update a specific layout in a creative"""
    creative = await db.creatives.find_one({"id": creative_id, "user_id": user["id"]})
    if not creative:
        raise HTTPException(status_code=404, detail="Creative not found")
    
    input_data = CreativeInput(**creative["input_data"])
    
    # Re-validate
    validation = validate_layout(updated_layout, input_data)
    updated_layout["validation_errors"] = validation.errors
    updated_layout["validation_warnings"] = validation.warnings
    updated_layout["is_valid"] = validation.is_valid
    
    # Update
    layouts = creative["layouts"]
    if layout_index < len(layouts):
        layouts[layout_index] = updated_layout
    
    await db.creatives.update_one(
        {"id": creative_id},
        {"$set": {
            "layouts": layouts,
            "updated_at": datetime.now(timezone.utc).isoformat()
        }}
    )
    
    return {"message": "Layout updated", "validation": validation.model_dump()}

@api_router.post("/creatives/{creative_id}/validate")
async def validate_creative(creative_id: str, user: dict = Depends(get_current_user)):
    """Validate a creative's selected layout"""
    creative = await db.creatives.find_one({"id": creative_id, "user_id": user["id"]})
    if not creative:
        raise HTTPException(status_code=404, detail="Creative not found")
    
    input_data = CreativeInput(**creative["input_data"])
    layout_index = creative.get("selected_layout_index", 0)
    layout = creative["layouts"][layout_index]
    
    validation = validate_layout(layout, input_data)
    return validation.model_dump()

@api_router.get("/projects/{project_id}/creatives")
async def get_project_creatives(project_id: str, user: dict = Depends(get_current_user)):
    creatives = await db.creatives.find(
        {"project_id": project_id, "user_id": user["id"]},
        {"_id": 0}
    ).to_list(100)
    return creatives

# ==================== EXPORT ENDPOINTS ====================

@api_router.post("/creatives/{creative_id}/export")
async def export_creative(
    creative_id: str,
    format: str = "png",
    layout_index: int = 0,
    user: dict = Depends(get_current_user)
):
    """Export creative as PNG or JPG"""
    creative = await db.creatives.find_one({"id": creative_id, "user_id": user["id"]})
    if not creative:
        raise HTTPException(status_code=404, detail="Creative not found")
    
    layout = creative["layouts"][layout_index]
    
    # Check validation
    if not layout.get("is_valid", True):
        errors = layout.get("validation_errors", [])
        raise HTTPException(
            status_code=400,
            detail={"message": "Cannot export invalid creative", "errors": errors}
        )
    
    # For now, return the layout data - actual image rendering would require html2image
    # This is a simplified version that returns layout JSON for client-side rendering
    return {
        "creative_id": creative_id,
        "layout": layout,
        "export_format": format,
        "message": "Use client-side rendering to export. Layout data provided."
    }

# ==================== COLOR PALETTE ====================

@api_router.post("/colors/extract")
async def extract_colors(file: UploadFile = File(...)):
    """Extract dominant colors from an image"""
    contents = await file.read()
    color_thief = ColorThief(io.BytesIO(contents))
    
    try:
        palette = color_thief.get_palette(color_count=6, quality=10)
        colors = [f"#{r:02x}{g:02x}{b:02x}" for r, g, b in palette]
        dominant = color_thief.get_color(quality=10)
        dominant_hex = f"#{dominant[0]:02x}{dominant[1]:02x}{dominant[2]:02x}"
        
        return {
            "dominant": dominant_hex,
            "palette": colors
        }
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Could not extract colors: {str(e)}")

@api_router.post("/colors/palettes")
async def save_color_palette(
    name: str,
    colors: List[str],
    user: dict = Depends(get_current_user)
):
    """Save a color palette for reuse"""
    palette_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc).isoformat()
    
    palette_doc = {
        "id": palette_id,
        "user_id": user["id"],
        "name": name,
        "colors": colors,
        "created_at": now
    }
    
    await db.color_palettes.insert_one(palette_doc)
    return palette_doc

@api_router.get("/colors/palettes")
async def get_color_palettes(user: dict = Depends(get_current_user)):
    palettes = await db.color_palettes.find({"user_id": user["id"]}, {"_id": 0}).to_list(100)
    return palettes

# ==================== BASIC ROUTES ====================

@api_router.get("/")
async def root():
    return {"message": "Retail Media Creative Builder API", "version": "1.0.0"}

@api_router.get("/health")
async def health():
    return {"status": "healthy"}

# Include the router
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
