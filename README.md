# Earo
Personal Website

## Run

    npm install
    npm run dev

## Engine

The renderer is [Stratus](https://github.com/Pucas01/Stratus)
```sh
git submodule update --init
emcmake cmake -S engine -B build-engine -DSLANGC=/path/to/slangc
cmake --build build-engine
```
