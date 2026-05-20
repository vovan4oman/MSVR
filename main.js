'use strict';

let gl;                         
let surface;                    
let shProgramWebCam;   
let shProgram;                  
let spaceball;                  
let stereoCam;                  

let iTextureWebCam = null;
let phoneRotationMatrix = m4.identity();
let video;
let rotationX = 0;
let rotationY = 0;
let rotationZ = 0;
let lastTime = null;

let audioContext;
let audioElement;
let audioSource;
let panner;
let biquadFilter;

let soundSphere;

let soundAngle = 0;
let soundRadius = 3;

let isDragging = false;
let lastMouseX = 0;


function startAudio() {

    audioContext = new (window.AudioContext || window.webkitAudioContext)();

    audioElement = new Audio("Twenty_One_Pilots_feat_ASAP_Rocky_-_Heavydirtysoul_(mp3.pm).mp3"); 
    audioElement.loop = true;

    audioSource = audioContext.createMediaElementSource(audioElement);

    // Просторовий звук
    panner = audioContext.createPanner();

    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';

    panner.refDistance = 1;
    panner.maxDistance = 10000;

    panner.rolloffFactor = 1;

    // Low Shelf Filter
    biquadFilter = audioContext.createBiquadFilter();

    biquadFilter.type = "lowshelf";

    biquadFilter.frequency.value = 1000;
    biquadFilter.gain.value = 15;

    
    const freqSlider = document.getElementById("filterFrequency");
    const gainSlider = document.getElementById("filterGain");

    freqSlider.addEventListener("input", () => {

        biquadFilter.frequency.value = freqSlider.value;

        document.getElementById("freqValue").textContent =
            freqSlider.value;
    });

    gainSlider.addEventListener("input", () => {

        biquadFilter.gain.value = gainSlider.value;

        document.getElementById("gainValue").textContent =
            gainSlider.value;
    });

    // Checkbox
    const checkbox = document.getElementById("filterToggle");

    checkbox.addEventListener("change", () => {

        audioSource.disconnect();
        panner.disconnect();
        biquadFilter.disconnect();

        if (checkbox.checked) {

            audioSource.connect(biquadFilter);
            biquadFilter.connect(panner);

        } else {

            audioSource.connect(panner);
        }

        panner.connect(audioContext.destination);
    });

    // стартове з'єднання
    audioSource.connect(biquadFilter);
    biquadFilter.connect(panner);
    panner.connect(audioContext.destination);

    audioElement.play();
}

function initSensor() {
    const socket = new WebSocket("ws://192.168.0.103:8080");

    socket.onmessage = (event) => {
        const data = JSON.parse(event.data);
        if (!data.payload) return;

        const last = data.payload[data.payload.length - 1];

        if (last.name === "gyroscope" && last.values) {
            const v = last.values;

            const now = performance.now();
            if (!lastTime) lastTime = now;

            const dt = (now - lastTime) / 1000;
            lastTime = now;

            // інтеграція ω → кут
            rotationX += v.x * dt;
            rotationY += v.y * dt;
            rotationZ += v.z * dt;

            phoneRotationMatrix =
                m4.multiply(
                    m4.axisRotation([1,0,0], rotationX),
                    m4.multiply(
                        m4.axisRotation([0,1,0], rotationY),
                        m4.axisRotation([0,0,1], rotationZ)
                    )
                );
        }
    };
}

// Constructor
function ShaderProgram(name, program) {
    this.name = name;
    this.prog = program;

    // Location of the vertex attribute variable in the shader program.
    this.iAttribVertex = -1;
    // Location of the texture coordinate attribute variable in the shader program.
    this.iAttribTexCoords = -1;
    // Location of the uniform specifying a color for the primitive.
    this.iColor = -1;
    // Location of the uniform matrix representing the combined transformation.
    this.iModelViewProjectionMatrix = -1;
    // Location of the uniform matrix representing the modelview transformation
    this.iModelViewMatrix = -1;

    this.iSampler = -1;

    this.Use = function() {
        gl.useProgram(this.prog);
    }
}

function draw() { 
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // PATH ZERO: DRAW ZERO PARALLAX WEBCAM
    if (video && video.readyState === video.HAVE_ENOUGH_DATA) {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, video);
    }

    shProgramWebCam.Use();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, iTextureWebCam);
    gl.uniform1i(shProgramWebCam.iSampler, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    
    shProgram.Use();
    
    let modelView = phoneRotationMatrix;

    // Рух джерела звуку навколо об'єкта
    let soundX = Math.cos(soundAngle + rotationY) * soundRadius;
    let soundZ = Math.sin(soundAngle + rotationY) * soundRadius;
    let soundY = Math.sin(rotationX) * 2.0;

    // позиція для WebAudio
    if (panner) {

        panner.positionX.value = soundX;
        panner.positionY.value = soundY;
        panner.positionZ.value = soundZ;
    }

    let rotateToPointZero = m4.axisRotation([0.707, 0.707, 0], 0.7);
    let translateToPointZero = m4.translation(0, -0.2, -12);

    const colorPolygon = new Float32Array([0.3, 0.6, 0.6, 0.9]);
    const colorEdge    = new Float32Array([0.8, 1.0, 1.0, 0.8]);

    let soundTranslate;
    let soundMatrix;
    // The FIRST PASS (for the left eye)
    let matrLeftFrustum = stereoCam.calcLeftFrustum();
    gl.uniformMatrix4fv(shProgram.iProjectionMatrix, false, matrLeftFrustum);

    let translateLeftEye = m4.translation(stereoCam.eyeSeparation/2, 0, 0);

    let matAccum0 = m4.multiply(rotateToPointZero, modelView);
    let matAccum1 = m4.multiply(translateLeftEye, matAccum0);
    let matAccum2 = m4.multiply(translateToPointZero, matAccum1);
        
    gl.uniformMatrix4fv(shProgram.iModelViewMatrix, false, matAccum2);

    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1, 0);
    
    gl.colorMask(true, false, false, true);
    gl.uniform4fv(shProgram.iColor, colorPolygon);
    surface.Draw();
    gl.uniform4fv(shProgram.iColor, colorEdge);
    surface.DrawWireframe();

    soundTranslate = m4.translation(soundX, soundY, soundZ);

    soundMatrix = m4.multiply(soundTranslate, matAccum2);

    gl.uniformMatrix4fv(
        shProgram.iModelViewMatrix,
        false,
        soundMatrix
    );

    gl.uniform4fv(
        shProgram.iColor,
        new Float32Array([0.8, 0.1, 0.1, 0.9])
    );

    soundSphere.Draw();

    // Wireframe
    gl.uniform4fv(
        shProgram.iColor,
        new Float32Array([1.0, 0.8, 0.8, 1.0])
    );

    soundSphere.DrawWireframe();

    // The SECOND PASS (for the right eye)
    gl.clear(gl.DEPTH_BUFFER_BIT);

    let matrRightFrustum = stereoCam.calcRightFrustum();
    gl.uniformMatrix4fv(shProgram.iProjectionMatrix, false, matrRightFrustum);

    let translateRightEye = m4.translation(-stereoCam.eyeSeparation/2, 0, 0);

    matAccum0 = m4.multiply(rotateToPointZero, modelView);
    matAccum1 = m4.multiply(translateRightEye, matAccum0);
    matAccum2 = m4.multiply(translateToPointZero, matAccum1);

    gl.uniformMatrix4fv(shProgram.iModelViewMatrix, false, matAccum2);

    gl.colorMask(false, true, true, true);
    gl.uniform4fv(shProgram.iColor, colorPolygon);
    surface.Draw();
    gl.uniform4fv(shProgram.iColor, colorEdge);
    surface.DrawWireframe();

    soundTranslate = m4.translation(soundX, soundY, soundZ);

    soundMatrix = m4.multiply(soundTranslate, matAccum2);

    gl.uniformMatrix4fv(
        shProgram.iModelViewMatrix,
        false,
        soundMatrix
    );

    gl.uniform4fv(
        shProgram.iColor,
        new Float32Array([0.8, 0.1, 0.1, 0.9])
    );

    soundSphere.Draw();

    // Wireframe
    gl.uniform4fv(
        shProgram.iColor,
        new Float32Array([1.0, 0.8, 0.8, 1.0])
    );

    soundSphere.DrawWireframe();

    // RESET specific params to their default state
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.colorMask(true, true, true, true);
}

/* Initialize the WebGL context. Called from init() */
function initGL() {
    let prog = createProgram(gl, vertexShaderSource, fragmentShaderSource);
    shProgram = new ShaderProgram('Basic', prog);
    shProgram.Use();

    shProgram.iAttribVertex = gl.getAttribLocation(prog, "vertex");
    shProgram.iModelViewMatrix = gl.getUniformLocation(prog, "ModelViewMatrix");
    shProgram.iProjectionMatrix = gl.getUniformLocation(prog, "ProjectionMatrix");
    shProgram.iColor = gl.getUniformLocation(prog, "color");

    let progWebCam = createProgram(gl, vertexShaderWebCamSource, fragmentShaderWebCamSource);
    shProgramWebCam = new ShaderProgram('WebCam', progWebCam);
    shProgramWebCam.Use();

    shProgramWebCam.iSampler = gl.getUniformLocation(progWebCam, "video");

    surface = new Model('KleinBottle');
    surface.CreateKleinBottleSurface(45, 30);

    soundSphere = new Model('SoundSphere');
    soundSphere.CreateSphere(20, 20, 0.15);
    
    // Initialize stereo camera
    stereoCam = new StereoCamera(
        0.7,     // decimeters
        14.0,   // decimeters
        1.3,    // aspect ratio of canvas
        0.4,    // radians
        8.0,    // decimeters
        90.0    // decimeters
    );

    gl.enable(gl.DEPTH_TEST);
}

function createProgram(gl, vShader, fShader) {
    let vsh = gl.createShader(gl.VERTEX_SHADER);
    gl.shaderSource(vsh, vShader);
    gl.compileShader(vsh);
    if (!gl.getShaderParameter(vsh, gl.COMPILE_STATUS)) {
        throw new Error("Error in vertex shader:  " + gl.getShaderInfoLog(vsh));
    }
    let fsh = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(fsh, fShader);
    gl.compileShader(fsh);
    if (!gl.getShaderParameter(fsh, gl.COMPILE_STATUS)) {
        throw new Error("Error in fragment shader:  " + gl.getShaderInfoLog(fsh));
    }
    let prog = gl.createProgram();
    gl.attachShader(prog, vsh);
    gl.attachShader(prog, fsh);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        throw new Error("Link error in program:  " + gl.getProgramInfoLog(prog));
    }
    return prog;
}

function updateParameters() {
    const eyeSep = parseFloat(document.getElementById('eyeSeparation').value);
    const fov = parseFloat(document.getElementById('fov').value);
    const near = parseFloat(document.getElementById('nearClipping').value);
    const conv = parseFloat(document.getElementById('convergence').value);
    
    stereoCam.eyeSeparation = eyeSep;
    stereoCam.FOV = fov;
    stereoCam.nearClippingDistance = near;
    stereoCam.convergence = conv;
    
    draw();
}

/**
 * initialization function that will be called when the page has loaded
 */
function init() {
    let canvas;
    try {
        canvas = document.getElementById("webglcanvas");

        canvas.addEventListener("mousedown", (e) => {
            isDragging = true;
            lastMouseX = e.clientX;
        });

        canvas.addEventListener("mouseup", () => {
            isDragging = false;
        });

        canvas.addEventListener("mouseleave", () => {
            isDragging = false;
        });

        canvas.addEventListener("mousemove", (e) => {

            if (!isDragging) return;

            let deltaX = e.clientX - lastMouseX;

            soundAngle += deltaX * 0.01;

            lastMouseX = e.clientX;
        });

        gl = canvas.getContext("webgl2");
        if (!gl) {
            throw "Browser does not support WebGL";
        }
    }
    catch (e) {
        document.querySelector("#canvas-holder").innerHTML =
            "<p>Sorry, could not get a WebGL graphics context.</p>";
        return;
    }
    try {
        initGL();  // initialize the WebGL graphics context
    }
    catch (e) {
        document.querySelector("#canvas-holder").innerHTML =
            "<p>Sorry, could not initialize the WebGL graphics context: " + e + "</p>";
        return;
    }

    video = document.createElement('video');
    video.autoplay = true;

    // Connect to video stream
    let constraints = {video: true};
    navigator.mediaDevices.getUserMedia(constraints).then(function (stream) {
        video.srcObject = stream;

        let track = stream.getVideoTracks()[0];
        let settings = track.getSettings();

        video.oncanplay = function () {
            console.log("Video object is ready to render frames");
            iTextureWebCam = CreateWebCamTexture(settings.width, settings.height);
        };

        // Fired when the browser has metadata (width, height, duration, etc.)
        video.onloadedmetadata = function () {
            console.log("Video object metadata is loaded:", video.videoWidth, video.videoHeight);
            video.play();
        };
    })
    .catch(function(err) {
        console.log(err.name + ": " + err.message);
    }
    );

    setInterval(draw, 20);

    //spaceball = new TrackballRotator(canvas, draw, 0);
    initSensor();
    draw();
}

function deg2rad(angle) {
    return angle * Math.PI / 180;
}