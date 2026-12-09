import os
import shutil
import gc
from ultralytics import YOLO

def main():
    gc.collect()
    data_yaml = os.path.abspath('yolo_nut_dataset/data.yaml')
    print(f"Using dataset config: {data_yaml}")
    
    print("Loading lightweight YOLOv8n backbone...")
    model = YOLO('yolov8n.pt')
    
    print("Starting ultra-low-memory training (imgsz=320, batch=2, epochs=15)...")
    results = model.train(
        data=data_yaml,
        epochs=15,
        imgsz=320,
        batch=2,
        device='cpu',
        workers=0,
        cache=False,
        amp=False,
        project='runs/nut_detect',
        name='yolov8_nut',
        exist_ok=True,
        verbose=True
    )
    
    best_weights = os.path.join('runs', 'nut_detect', 'yolov8_nut', 'weights', 'best.pt')
    target_dir = os.path.abspath('backend/models')
    os.makedirs(target_dir, exist_ok=True)
    target_weights = os.path.join(target_dir, 'nut_detector_best.pt')
    
    if os.path.exists(best_weights):
        shutil.copy(best_weights, target_weights)
        print(f"SUCCESS: Best trained model saved to {target_weights}")
    else:
        last_weights = os.path.join('runs', 'nut_detect', 'yolov8_nut', 'weights', 'last.pt')
        if os.path.exists(last_weights):
            shutil.copy(last_weights, target_weights)
            print(f"SUCCESS: Model saved to {target_weights}")

if __name__ == '__main__':
    main()
